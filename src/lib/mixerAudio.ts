/**
 * Áudio do Mixer com rotas de eco SEPARADAS:
 *
 * - Decks: AudioContext próprio, com seu delay/feedback/filtro. O slider
 *   "Eco de dub" e a cauda de eco ao pausar vivem só aqui.
 * - Sirenes/samples: outro AudioContext, com outro delay/feedback/filtro.
 *   A "Duração do eco" das sirenes mexe só no feedback deste grafo.
 *
 * Nenhuma fonte cruza: sirene nunca entra no eco dos decks e deck nunca
 * entra no eco das sirenes. O player da Biblioteca/feed continua no
 * motor antigo (src/lib/audio.ts), sem eco de mixer.
 */

import { lightAudioUrl } from './media';

/* ------------------------------------------------------------------ */
/* Grafo compartilhado (um por rota)                                   */
/* ------------------------------------------------------------------ */

interface EchoGraph {
  ctx: AudioContext;
  master: GainNode;
  /** Entrada do eco: fontes conectam aqui (via ganho próprio). */
  echoIn: GainNode;
  feedback: GainNode;
  delaySec: number;
}

function buildGraph(delaySec: number, filterHz: number, echoOutGain: number): EchoGraph {
  const ctx = new AudioContext();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.ratio.value = 6;
  compressor.connect(ctx.destination);

  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(compressor);

  // Eco de dub: delay com realimentação filtrada (cada repetição escurece).
  const delay = ctx.createDelay(2);
  delay.delayTime.value = delaySec;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterHz;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.42;
  const echoOut = ctx.createGain();
  echoOut.gain.value = echoOutGain;
  delay.connect(filter).connect(feedback).connect(delay);
  delay.connect(echoOut).connect(compressor);

  const echoIn = ctx.createGain();
  echoIn.gain.value = 1;
  echoIn.connect(delay);

  return { ctx, master, echoIn, feedback, delaySec };
}

function resume(graph: EchoGraph) {
  if (graph.ctx.state === 'suspended') void graph.ctx.resume();
}

/** Saída de uma voz: seco no master + envio pro eco da própria rota. */
function voiceOut(graph: EchoGraph, sendAmount: number) {
  const out = graph.ctx.createGain();
  out.connect(graph.master);
  const send = graph.ctx.createGain();
  send.gain.value = sendAmount;
  out.connect(send).connect(graph.echoIn);
  return { out, send };
}

/**
 * Soltar o pad: o seco some rápido, mas o envio sobe um instante antes,
 * então a última fatia do som alimenta o delay e a cauda de eco ringa
 * sozinha pelo tempo configurado no feedback da rota.
 */
function releaseWithTail(graph: EchoGraph, out: GainNode, send: GainNode, baseSend: number) {
  const now = graph.ctx.currentTime;
  send.gain.cancelScheduledValues(now);
  send.gain.setTargetAtTime(Math.min(1.1, baseSend * 1.9), now, 0.012);
  out.gain.cancelScheduledValues(now);
  out.gain.setTargetAtTime(0.0001, now + 0.02, 0.028);
}

/* ------------------------------------------------------------------ */
/* Rota dos decks                                                      */
/* ------------------------------------------------------------------ */

let deckGraph: EchoGraph | null = null;
let deckEchoAmount = 0.35;

function decks(): EchoGraph {
  if (!deckGraph) {
    deckGraph = buildGraph(0.375, 1800, 0.5); // colcheia pontuada a ~80bpm
    deckGraph.echoIn.gain.value = deckEchoAmount;
  }
  resume(deckGraph);
  return deckGraph;
}

/** Intensidade do eco dos decks (slider "Eco de dub"). Não toca nas sirenes. */
export function setDeckEchoAmount(amount: number) {
  deckEchoAmount = amount;
  if (deckGraph) {
    deckGraph.echoIn.gain.setTargetAtTime(amount, deckGraph.ctx.currentTime, 0.05);
  }
}

/**
 * Canal de um deck: tune real (arquivo) roteada pelo grafo dos decks via
 * MediaElementSource, pra ter eco e cauda ao pausar. Se a URL não permitir
 * CORS (o elemento nem carrega com crossOrigin), cai pra reprodução direta
 * sem eco — a música nunca fica muda por causa do roteamento.
 */
export class DeckChannel {
  private element: HTMLAudioElement;
  private graph: EchoGraph | null = null;
  private deckGain: GainNode | null = null;
  private send: GainNode | null = null;
  private level = 0.85;
  private rate = 1;
  private pauseTimer: number | null = null;
  private fellBack = false;
  private triedOriginal = false;
  private disposed = false;
  onEnded: (() => void) | null = null;
  onDuration: ((sec: number) => void) | null = null;

  constructor(private url: string) {
    this.element = this.createElement(true);
  }

  private createElement(routed: boolean): HTMLAudioElement {
    const el = new Audio();
    // Metadata só: o arquivo (leve, MP3 128k) baixa de verdade no play.
    el.preload = 'metadata';
    if (routed) el.crossOrigin = 'anonymous';
    el.onended = () => this.onEnded?.();
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) this.onDuration?.(el.duration);
    };
    el.onerror = () => {
      if (this.disposed) return;
      // Sem CORS no modo roteado: tenta direto. Transformação leve
      // recusada: tenta a URL original. A música nunca fica muda.
      if (routed && !this.fellBack) this.fallbackToDirect();
      else if (!this.triedOriginal) {
        this.triedOriginal = true;
        const wasPlaying = !el.paused;
        el.src = this.url;
        if (wasPlaying) void el.play().catch(() => undefined);
      }
    };
    el.src = this.triedOriginal ? this.url : (lightAudioUrl(this.url) ?? this.url);
    if (routed) this.route(el);
    el.playbackRate = this.rate;
    this.applyLevel();
    return el;
  }

  private route(el: HTMLAudioElement) {
    const graph = decks();
    this.graph = graph;
    const source = graph.ctx.createMediaElementSource(el);
    this.deckGain = graph.ctx.createGain();
    this.deckGain.gain.value = this.level;
    this.send = graph.ctx.createGain();
    this.send.gain.value = 0.35;
    source.connect(this.deckGain).connect(graph.master);
    this.deckGain.connect(this.send).connect(graph.echoIn);
  }

  private fallbackToDirect() {
    this.fellBack = true;
    const wasPlaying = !this.element.paused;
    const at = this.element.currentTime;
    this.element.pause();
    this.deckGain?.disconnect();
    this.send?.disconnect();
    this.deckGain = null;
    this.send = null;
    this.graph = null;
    this.element = this.createElement(false);
    this.element.currentTime = at;
    if (wasPlaying) void this.element.play().catch(() => undefined);
  }

  get currentTime(): number {
    return this.element.currentTime;
  }

  get paused(): boolean {
    return this.element.paused;
  }

  play() {
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    if (this.graph && this.deckGain && this.send) {
      resume(this.graph);
      const now = this.graph.ctx.currentTime;
      this.send.gain.cancelScheduledValues(now);
      this.send.gain.setTargetAtTime(0.35, now, 0.02);
      this.deckGain.gain.cancelScheduledValues(now);
      this.deckGain.gain.setTargetAtTime(this.level, now, 0.03);
    }
    void this.element.play().catch(() => undefined);
  }

  /**
   * Pausa com leve eco dub: o envio pro delay sobe por ~140ms enquanto o
   * seco desce, o elemento para e a cauda do eco ringa sozinha.
   */
  pauseWithEchoTail() {
    if (this.element.paused || this.pauseTimer !== null) {
      this.element.pause();
      return;
    }
    if (!this.graph || !this.deckGain || !this.send) {
      this.element.pause(); // rota direta (sem CORS): pausa seca
      return;
    }
    const now = this.graph.ctx.currentTime;
    this.send.gain.cancelScheduledValues(now);
    this.send.gain.setTargetAtTime(1.6, now, 0.015);
    this.deckGain.gain.cancelScheduledValues(now);
    this.deckGain.gain.setTargetAtTime(0.0001, now + 0.03, 0.045);
    this.pauseTimer = window.setTimeout(() => {
      this.pauseTimer = null;
      this.element.pause();
      // Restaura os ganhos com o deck parado (inaudível) pro próximo play.
      if (this.graph && this.deckGain && this.send) {
        const t = this.graph.ctx.currentTime;
        this.send.gain.setTargetAtTime(0.35, t, 0.02);
        this.deckGain.gain.setTargetAtTime(this.level, t, 0.02);
      }
    }, 170);
  }

  /** Para na hora (rewind: o efeito de volta cobre o corte). */
  pauseNow() {
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    this.element.pause();
    if (this.graph && this.deckGain && this.send) {
      const now = this.graph.ctx.currentTime;
      this.send.gain.cancelScheduledValues(now);
      this.send.gain.setTargetAtTime(0.35, now, 0.02);
      this.deckGain.gain.cancelScheduledValues(now);
      this.deckGain.gain.setTargetAtTime(this.level, now, 0.02);
    }
  }

  seek(sec: number) {
    this.element.currentTime = Math.max(0, sec);
  }

  setLevel(level: number) {
    this.level = level;
    this.applyLevel();
  }

  private applyLevel() {
    if (this.graph && this.deckGain) {
      this.deckGain.gain.setTargetAtTime(this.level, this.graph.ctx.currentTime, 0.03);
    } else {
      this.element.volume = Math.min(1, this.level);
    }
  }

  setRate(rate: number) {
    this.rate = rate;
    this.element.playbackRate = rate;
  }

  dispose() {
    this.disposed = true;
    if (this.pauseTimer !== null) window.clearTimeout(this.pauseTimer);
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
    this.deckGain?.disconnect();
    this.send?.disconnect();
  }
}

/** Rewind do deck: disco voltando, com cauda no eco DOS DECKS. */
export function playDeckRewind() {
  const graph = decks();
  const { ctx } = graph;
  const t = ctx.currentTime;
  const { out, send } = voiceOut(graph, 0.9);
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(900, t);
  osc.frequency.exponentialRampToValueAtTime(120, t + 0.45);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 4;
  filter.frequency.setValueAtTime(2400, t);
  filter.frequency.exponentialRampToValueAtTime(500, t + 0.45);
  out.gain.setValueAtTime(0.16, t);
  out.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  osc.connect(filter).connect(out);
  osc.start(t);
  osc.stop(t + 0.55);
  void send;
}

/* ------------------------------------------------------------------ */
/* Rota das sirenes e samples                                          */
/* ------------------------------------------------------------------ */

let sirenGraph: EchoGraph | null = null;
let sirenEchoSec = 1.4;

/** Feedback pra cauda cair ~60dB em `sec` segundos (repetição a cada delay). */
function feedbackForDuration(sec: number, delaySec: number): number {
  if (sec <= 0.05) return 0;
  const f = Math.exp((Math.log(0.001) * delaySec) / sec);
  return Math.min(0.88, Math.max(0, f));
}

function sirens(): EchoGraph {
  if (!sirenGraph) {
    sirenGraph = buildGraph(0.34, 1500, 0.55);
    sirenGraph.feedback.gain.value = feedbackForDuration(sirenEchoSec, sirenGraph.delaySec);
  }
  resume(sirenGraph);
  return sirenGraph;
}

/**
 * Duração do eco das sirenes (segundos de cauda). Mexe só no feedback do
 * grafo das sirenes — o eco dos decks não sente nada.
 */
export function setSirenEchoDuration(sec: number) {
  sirenEchoSec = sec;
  if (sirenGraph) {
    sirenGraph.feedback.gain.setTargetAtTime(
      feedbackForDuration(sec, sirenGraph.delaySec),
      sirenGraph.ctx.currentTime,
      0.05,
    );
  }
}

export function getSirenEchoDuration(): number {
  return sirenEchoSec;
}

/* Voz analógica: quadrada crua + sub, passa-baixas ressonante e saturação
   leve — o timbre da sirene clássica de sound system, sem brilho espacial. */
function analogVoice(graph: EchoGraph, out: GainNode, filterHz: number, q = 3) {
  const { ctx } = graph;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterHz;
  filter.Q.value = q;
  const drive = ctx.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(1.9 * x);
  }
  drive.curve = curve;
  filter.connect(drive).connect(out);
  return filter;
}

let cachedNoise: { ctx: AudioContext; buffer: AudioBuffer } | null = null;
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!cachedNoise || cachedNoise.ctx !== ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    cachedNoise = { ctx, buffer };
  }
  return cachedNoise.buffer;
}

/** Sopro de ar baixinho (palheta/membrana), pra tirar o som de "sintetizador limpo". */
function breath(graph: EchoGraph, out: GainNode, hz: number, level: number) {
  const { ctx } = graph;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = hz;
  filter.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.value = level;
  src.connect(filter).connect(g).connect(out);
  src.start();
  return src;
}

export type SirenKind = 'dub' | 'classic' | 'sweep' | 'horn';

/**
 * Sirene segurar-pra-tocar: start ao apertar, stop ao soltar (com cauda
 * de eco na rota das sirenes).
 */
export function startSiren(kind: SirenKind): () => void {
  const graph = sirens();
  const { ctx } = graph;
  const t = ctx.currentTime;
  const baseSend = 0.38;
  const { out, send } = voiceOut(graph, baseSend);
  const peak = kind === 'horn' ? 0.2 : 0.16;
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(peak, t + (kind === 'horn' ? 0.07 : 0.045));

  const nodes: OscillatorNode[] = [];
  const extra: AudioBufferSourceNode[] = [];
  const voice = analogVoice(graph, out, kind === 'horn' ? 1250 : 1850, kind === 'classic' ? 5 : 3);
  const mk = (type: OscillatorType, freq: number, gainValue = 1) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = gainValue;
    o.connect(g).connect(voice);
    o.start();
    nodes.push(o);
    return o;
  };
  const lfoTo = (
    target: AudioParam,
    type: OscillatorType,
    rateHz: number,
    depthHz: number,
    smoothHz?: number,
  ) => {
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = type;
    lfo.frequency.value = rateHz;
    lfoGain.gain.value = depthHz;
    if (smoothHz) {
      // Suaviza a onda quadrada: o tom desliza entre os dois, igual ao circuito.
      const smooth = ctx.createBiquadFilter();
      smooth.type = 'lowpass';
      smooth.frequency.value = smoothHz;
      lfo.connect(smooth).connect(lfoGain).connect(target);
    } else {
      lfo.connect(lfoGain).connect(target);
    }
    lfo.start();
    nodes.push(lfo);
    return lfo;
  };
  // Deriva analógica: pitch nunca 100% parado.
  const drift = (target: AudioParam, depthHz: number) => lfoTo(target, 'sine', 0.63, depthHz);

  if (kind === 'dub') {
    // Varredura lenta, o clássico "uóóó" do baile, com sub acompanhando.
    const o = mk('square', 540);
    const sub = mk('sine', 270, 0.4);
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.42;
    const depthMain = ctx.createGain();
    depthMain.gain.value = 250;
    const depthSub = ctx.createGain();
    depthSub.gain.value = 125;
    lfo.connect(depthMain).connect(o.frequency);
    lfo.connect(depthSub).connect(sub.frequency);
    lfo.start();
    nodes.push(lfo);
    drift(o.frequency, 3);
  } else if (kind === 'classic') {
    // Dois tons alternando com deslize, sirene de rua antiga.
    const o = mk('square', 660);
    mk('sine', 330, 0.25);
    lfoTo(o.frequency, 'square', 0.85, 170, 7);
    drift(o.frequency, 2.5);
  } else if (kind === 'sweep') {
    // Sweep largo e escuro, subindo e descendo devagar.
    const o = mk('square', 780, 0.85);
    const sub = mk('sine', 390, 0.3);
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.value = 0.2;
    const depthMain = ctx.createGain();
    depthMain.gain.value = 430;
    const depthSub = ctx.createGain();
    depthSub.gain.value = 215;
    lfo.connect(depthMain).connect(o.frequency);
    lfo.connect(depthSub).connect(sub.frequency);
    lfo.start();
    nodes.push(lfo);
    drift(o.frequency, 4);
  } else {
    // Air horn: palhetas desafinadas de leve, com "scoop" de pitch na
    // entrada e sopro de ar — buzina de verdade, não acorde de synth.
    for (const [freq, gain] of [
      [370, 0.7],
      [466, 0.6],
      [554, 0.5],
    ] as const) {
      const o = mk('sawtooth', freq * 0.93, gain);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
      drift(o.frequency, 1.6);
    }
    extra.push(breath(graph, out, 900, 0.012));
  }

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    releaseWithTail(graph, out, send, baseSend);
    window.setTimeout(() => {
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {
          /* já parou */
        }
      });
      extra.forEach((n) => {
        try {
          n.stop();
        } catch {
          /* já parou */
        }
      });
    }, 320);
  };
}

/** Decodifica arquivo de sirene importada no contexto das sirenes. */
export async function decodeSirenFile(file: File): Promise<AudioBuffer> {
  const graph = sirens();
  return graph.ctx.decodeAudioData(await file.arrayBuffer());
}

/** Decodifica bytes baixados (sirene salva) no contexto das sirenes. */
export async function decodeSirenBytes(data: ArrayBuffer): Promise<AudioBuffer> {
  const graph = sirens();
  return graph.ctx.decodeAudioData(data);
}

/**
 * Sirene importada do celular: loop enquanto segura, eco da rota das
 * sirenes com a duração configurada, cauda ao soltar.
 */
export function startImportedSiren(buffer: AudioBuffer): () => void {
  const graph = sirens();
  const { ctx } = graph;
  const t = ctx.currentTime;
  const baseSend = 0.38;
  const { out, send } = voiceOut(graph, baseSend);
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.85, t + 0.04);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(out);
  source.start();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    releaseWithTail(graph, out, send, baseSend);
    window.setTimeout(() => {
      try {
        source.stop();
      } catch {
        /* já parou */
      }
    }, 320);
  };
}

/** Sirene variável do pad XY: segura e arrasta; soltar para com cauda. */
export function startVariableSiren() {
  const graph = sirens();
  const { ctx } = graph;
  const baseSend = 0.38;
  const { out, send } = voiceOut(graph, baseSend);
  out.gain.value = 0;
  const voice = analogVoice(graph, out, 1600, 4);
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 440;
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = 220;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.3;
  sub.connect(subGain).connect(voice);
  const driftOsc = ctx.createOscillator();
  const driftGain = ctx.createGain();
  driftOsc.frequency.value = 0.7;
  driftGain.gain.value = 4;
  driftOsc.connect(driftGain).connect(osc.frequency);
  osc.connect(voice);
  osc.start();
  sub.start();
  driftOsc.start();
  let stopped = false;
  return {
    update(freqHz: number, force: number) {
      const now = ctx.currentTime;
      osc.frequency.setTargetAtTime(freqHz, now, 0.035);
      sub.frequency.setTargetAtTime(freqHz / 2, now, 0.035);
      // Força abre o filtro (mais pressão) e aumenta a deriva.
      voice.frequency.setTargetAtTime(
        Math.min(4200, Math.max(700, freqHz * (1.6 + force * 2.2))),
        now,
        0.05,
      );
      driftGain.gain.setTargetAtTime(3 + force * 14, now, 0.05);
      out.gain.setTargetAtTime(0.05 + force * 0.15, now, 0.04);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      releaseWithTail(graph, out, send, baseSend);
      window.setTimeout(() => {
        [osc, sub, driftOsc].forEach((n) => {
          try {
            n.stop();
          } catch {
            /* ok */
          }
        });
      }, 320);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Samples (segurar = repete enquanto segura; soltar = cauda de eco)   */
/* ------------------------------------------------------------------ */

export type SampleKind =
  'rewind' | 'drop' | 'boom' | 'subdrop' | 'apito' | 'virada' | 'rimshot' | 'skank' | 'riser';

const SAMPLE_DUR: Record<SampleKind, number> = {
  rewind: 0.55,
  drop: 0.45,
  boom: 0.95,
  subdrop: 1.45,
  apito: 0.65,
  virada: 0.65,
  rimshot: 0.22,
  skank: 0.3,
  riser: 1.15,
};

function playSampleOnce(graph: EchoGraph, kind: SampleKind) {
  const { ctx } = graph;
  const t = ctx.currentTime;
  const { out } = voiceOut(graph, 0.55);
  out.gain.value = 0.9;
  const voice = analogVoice(graph, out, 2400, 2.5);

  const tone = (
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    vol: number,
    at = t,
    throughVoice = true,
  ) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(throughVoice ? voice : out);
    o.start(at);
    o.stop(at + dur + 0.05);
  };
  const noise = (
    dur: number,
    vol: number,
    filterFreq: number,
    type: BiquadFilterType = 'lowpass',
    at = t,
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f).connect(g).connect(out);
    src.start(at);
    src.stop(at + dur + 0.05);
  };

  switch (kind) {
    case 'rewind': {
      // Disco voltando, filtrado — igual ao rewind do deck, mas na rota das sirenes.
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 4;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(900, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.45);
      f.frequency.setValueAtTime(2400, t);
      f.frequency.exponentialRampToValueAtTime(500, t + 0.45);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.55);
      break;
    }
    case 'drop':
      // Queda de pitch de sirene analógica (o antigo "laser", sem ficção).
      tone('square', 1150, 240, 0.4, 0.13);
      tone('sine', 575, 120, 0.4, 0.07);
      break;
    case 'boom':
      tone('sine', 120, 32, 0.9, 0.6, t, false);
      noise(0.4, 0.16, 380);
      break;
    case 'subdrop':
      tone('sine', 220, 28, 1.4, 0.55, t, false);
      break;
    case 'apito': {
      // Apito de festa: tom agudo com tremolo rápido de bolinha.
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 2350;
      const trem = ctx.createOscillator();
      const tremGain = ctx.createGain();
      trem.frequency.value = 28;
      tremGain.gain.value = 0.05;
      trem.connect(tremGain).connect(g.gain);
      g.gain.setValueAtTime(0.09, t);
      g.gain.setValueAtTime(0.09, t + 0.5);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      o.connect(g).connect(out);
      o.start(t);
      trem.start(t);
      o.stop(t + 0.65);
      trem.stop(t + 0.65);
      noise(0.55, 0.02, 5200, 'bandpass');
      break;
    }
    case 'virada':
      for (let i = 0; i < 8; i++) noise(0.06, 0.09 + i * 0.02, 4800, 'highpass', t + i * 0.07);
      break;
    case 'rimshot':
      noise(0.05, 0.24, 2900, 'bandpass');
      tone('triangle', 800, 500, 0.06, 0.12);
      break;
    case 'skank':
      tone('square', 660, 660, 0.14, 0.1);
      tone('square', 880, 880, 0.14, 0.08);
      tone('square', 990, 990, 0.14, 0.05);
      break;
    case 'riser':
      // Subida escura de sirene, filtrada — pressão, não nave espacial.
      tone('square', 160, 980, 1.1, 0.09);
      tone('sine', 80, 490, 1.1, 0.06);
      noise(1.1, 0.035, 2600, 'bandpass');
      break;
  }
}

/**
 * Sample segurar-pra-tocar: dispara ao apertar e repete enquanto segura;
 * soltar corta as repetições e a última cauda ringa no eco das sirenes.
 */
export function startSample(kind: SampleKind): () => void {
  const graph = sirens();
  playSampleOnce(graph, kind);
  const timer = window.setInterval(
    () => playSampleOnce(graph, kind),
    Math.round(SAMPLE_DUR[kind] * 1000),
  );
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
  };
}
