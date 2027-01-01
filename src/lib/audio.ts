/**
 * Motor de áudio do ZonaDub (WebAudio puro, sem arquivos).
 * - Tune sem arquivo cai num dub sintetizado (baixo + skank + chimbal) a partir da "seed".
 * - Sirenes e samples também são sintetizados e passam pelo eco de dub.
 * - Tunes enviadas do celular usam HTMLAudioElement (ver MixerPage).
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let echoSend: GainNode | null = null;

export function audioContext(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(compressor);

    // Eco de dub: delay com realimentação filtrada.
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.375; // colcheia pontuada a ~80bpm
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.5;
    delay.connect(filter).connect(feedback).connect(delay);
    delay.connect(echoOut).connect(compressor);

    echoSend = ctx.createGain();
    echoSend.gain.value = 0.35;
    echoSend.connect(delay);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function masterGain(): GainNode {
  audioContext();
  return master!;
}

/**
 * Foco de áudio: quem começa a tocar pausa os outros grupos.
 * Decks são um grupo só (A e B tocam juntos na mixagem); o player da
 * Biblioteca, a tune do feed e a música fixada pausam decks e entre si.
 */
const focusPausers = new Map<string, { group: string; pause: () => void }>();

export function registerAudioFocus(id: string, group: string, pause: () => void): () => void {
  focusPausers.set(id, { group, pause });
  return () => {
    if (focusPausers.get(id)?.pause === pause) focusPausers.delete(id);
  };
}

export function claimAudioFocus(group: string) {
  focusPausers.forEach((entry) => {
    if (entry.group !== group) entry.pause();
  });
}

export function setEchoAmount(amount: number) {
  audioContext();
  if (echoSend && ctx) echoSend.gain.setTargetAtTime(amount, ctx.currentTime, 0.05);
}

function sendToEcho(node: AudioNode, amount = 0.5) {
  audioContext();
  const g = ctx!.createGain();
  g.gain.value = amount;
  node.connect(g).connect(echoSend!);
}

const SCALE = [0, 3, 5, 7, 10, 12, 15];
function seeded(seed: number, step: number): number {
  const x = Math.sin(seed * 127.1 + step * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Player de tune sintetizada com pause que RETOMA do ponto (offset guardado). */
export class SynthTunePlayer {
  private timer: number | null = null;
  private startedAt = 0;
  private offsetSec = 0;
  private nextStep = 0;
  private nextStepTime = 0;
  readonly gain: GainNode;
  playing = false;
  rate = 1;
  /** Chamado quando a tune chega ao fim sozinha (fila do player avança). */
  onEnded: (() => void) | null = null;

  constructor(
    private seed: number,
    readonly durationSec: number,
  ) {
    audioContext();
    this.gain = ctx!.createGain();
    this.gain.gain.value = 0.8;
    this.gain.connect(master!);
    sendToEcho(this.gain, 0.25);
  }

  get positionSec(): number {
    if (!this.playing || !ctx) return this.offsetSec;
    return Math.min(
      this.durationSec,
      this.offsetSec + (ctx.currentTime - this.startedAt) * this.rate,
    );
  }

  play() {
    audioContext();
    if (this.playing) return;
    if (this.offsetSec >= this.durationSec) this.offsetSec = 0;
    this.playing = true;
    this.startedAt = ctx!.currentTime;
    const stepDur = 60 / 72 / 2; // 72bpm, semicolcheia... na prática: passo de colcheia
    this.nextStep = Math.floor(this.offsetSec / stepDur);
    this.nextStepTime = ctx!.currentTime + 0.06;
    this.timer = window.setInterval(() => this.schedule(stepDur), 80);
  }

  pause() {
    if (!this.playing) return;
    this.offsetSec = this.positionSec; // guarda o ponto: play retoma daqui
    this.playing = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
  }

  seek(sec: number) {
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.offsetSec = Math.max(0, Math.min(this.durationSec, sec));
    if (wasPlaying) this.play();
  }

  stop() {
    this.pause();
    this.offsetSec = 0;
  }

  private schedule(stepDur: number) {
    if (!ctx) return;
    while (this.nextStepTime < ctx.currentTime + 0.22) {
      const pos = this.offsetSec + (this.nextStepTime - this.startedAt) * this.rate;
      if (pos >= this.durationSec) {
        this.stop();
        this.onEnded?.();
        return;
      }
      this.playStep(this.nextStep, this.nextStepTime);
      this.nextStep += 1;
      this.nextStepTime += stepDur / this.rate;
    }
  }

  private playStep(step: number, time: number) {
    if (!ctx) return;
    const root = 55 * Math.pow(2, (this.seed % 5) / 12); // Lá grave variando por tune
    const bar = Math.floor(step / 8) % 4;
    const chordRoots = [0, 0, 3, 5];
    const degree = SCALE[Math.floor(seeded(this.seed, step) * SCALE.length)];

    // Baixo: tempos fortes
    if (step % 2 === 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value =
        root * Math.pow(2, (chordRoots[bar] + (step % 8 === 6 ? degree : 0)) / 12);
      g.gain.setValueAtTime(0.5, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.34);
      osc.connect(g).connect(this.gain);
      osc.start(time);
      osc.stop(time + 0.36);
    }
    // Skank: contratempo
    if (step % 2 === 1) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      osc.type = 'square';
      osc.frequency.value = root * 8 * Math.pow(2, (chordRoots[bar] + 7) / 12);
      f.type = 'bandpass';
      f.frequency.value = 1600;
      g.gain.setValueAtTime(0.08, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      osc.connect(f).connect(g).connect(this.gain);
      osc.start(time);
      osc.stop(time + 0.14);
    }
    // Chimbal
    if (step % 4 === 2) {
      const buffer = noiseBuffer(0.05);
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      const f = ctx.createBiquadFilter();
      src.buffer = buffer;
      f.type = 'highpass';
      f.frequency.value = 7000;
      g.gain.setValueAtTime(0.06, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
      src.connect(f).connect(g).connect(this.gain);
      src.start(time);
    }
  }
}

let cachedNoise: AudioBuffer | null = null;
function noiseBuffer(sec: number): AudioBuffer {
  audioContext();
  if (!cachedNoise) {
    cachedNoise = ctx!.createBuffer(1, ctx!.sampleRate, ctx!.sampleRate);
    const data = cachedNoise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  void sec;
  return cachedNoise;
}

/** Efeito de disco voltando (rewind) com cauda de eco. */
export function playRewind() {
  audioContext();
  const t = ctx!.currentTime;
  const osc = ctx!.createOscillator();
  const g = ctx!.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(900, t);
  osc.frequency.exponentialRampToValueAtTime(120, t + 0.45);
  const f = ctx!.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(2400, t);
  f.frequency.exponentialRampToValueAtTime(500, t + 0.45);
  g.gain.setValueAtTime(0.16, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  osc.connect(f).connect(g).connect(master!);
  sendToEcho(g, 0.9);
  osc.start(t);
  osc.stop(t + 0.55);
}

export type SirenKind = 'dub' | 'classic' | 'space' | 'horn';

/**
 * Voz de sirene analógica clássica de sound system (estilo NJD/dub siren):
 * oscilador quadrado cru, filtrado passa-baixas com um toque de saturação,
 * sem brilho "galáctico". Devolve os nós para parar depois.
 */
function sirenVoice(out: GainNode, filterFreq: number, q = 3) {
  const filter = ctx!.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  filter.Q.value = q;
  const drive = ctx!.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(1.8 * x);
  }
  drive.curve = curve;
  filter.connect(drive).connect(out);
  return filter;
}

/** Liga uma sirene e devolve a função de desligar. */
export function startSiren(kind: SirenKind): () => void {
  audioContext();
  const t = ctx!.currentTime;
  const out = ctx!.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(kind === 'horn' ? 0.2 : 0.16, t + 0.04);
  out.connect(master!);
  sendToEcho(out, 0.38); // eco presente, mas seco o bastante pra soar real

  const nodes: OscillatorNode[] = [];
  const voice = sirenVoice(out, kind === 'horn' ? 1300 : 1900, kind === 'classic' ? 5 : 3);
  const mk = (type: OscillatorType, freq: number, gainValue = 1) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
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
    const lfo = ctx!.createOscillator();
    const lfoGain = ctx!.createGain();
    lfo.type = type;
    lfo.frequency.value = rateHz;
    lfoGain.gain.value = depthHz;
    if (smoothHz) {
      // Suaviza a onda quadrada do LFO: a troca de tom desliza, igual ao circuito analógico.
      const smooth = ctx!.createBiquadFilter();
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

  if (kind === 'dub') {
    // Varredura lenta de pitch, o clássico "uóóó" do baile.
    const o = mk('square', 540);
    mk('sine', 270, 0.35); // corpo uma oitava abaixo
    lfoTo(o.frequency, 'sine', 0.42, 250);
  } else if (kind === 'classic') {
    // Dois tons alternando com deslize, tipo sirene de rua antiga.
    const o = mk('square', 660);
    lfoTo(o.frequency, 'square', 0.85, 170, 7);
  } else if (kind === 'space') {
    // Sweep largo subindo e descendo devagar, timbre escuro (nada de ficção).
    const o = mk('square', 820, 0.8);
    lfoTo(o.frequency, 'triangle', 0.22, 480);
  } else {
    // Air horn: palhetas desafinadas de leve, filtradas.
    mk('sawtooth', 370, 0.7);
    mk('sawtooth', 466, 0.6);
    mk('sawtooth', 554, 0.5);
  }

  return () => {
    if (!ctx) return;
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(0.0001, now, 0.03);
    window.setTimeout(
      () =>
        nodes.forEach((n) => {
          try {
            n.stop();
          } catch {
            /* já parou */
          }
        }),
      220,
    );
  };
}

/** Decodifica um arquivo de áudio do celular (sirene importada). */
export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const context = audioContext();
  const data = await file.arrayBuffer();
  return context.decodeAudioData(data);
}

/**
 * Toca uma sirene importada do celular em loop, pelo master e pelo eco de dub,
 * igual às sirenes sintetizadas. Devolve a função de parar.
 */
export function startImportedSiren(buffer: AudioBuffer): () => void {
  audioContext();
  const t = ctx!.currentTime;
  const out = ctx!.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.85, t + 0.04);
  out.connect(master!);
  sendToEcho(out, 0.38);
  const source = ctx!.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(out);
  source.start();
  let stopped = false;
  return () => {
    if (stopped || !ctx) return;
    stopped = true;
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(0.0001, now, 0.03);
    window.setTimeout(() => {
      try {
        source.stop();
      } catch {
        /* já parou */
      }
    }, 220);
  };
}

/** Sirene de frequência variável (pad XY): retorna controle para atualizar Hz/força. */
export function startVariableSiren() {
  audioContext();
  const out = ctx!.createGain();
  out.gain.value = 0;
  out.connect(master!);
  sendToEcho(out, 0.38);
  const voice = sirenVoice(out, 1600, 4);
  const osc = ctx!.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 440;
  // Deriva analógica leve: o pitch nunca fica 100% parado.
  const drift = ctx!.createOscillator();
  const driftGain = ctx!.createGain();
  drift.frequency.value = 0.7;
  driftGain.gain.value = 4;
  drift.connect(driftGain).connect(osc.frequency);
  osc.connect(voice);
  osc.start();
  drift.start();
  return {
    update(freqHz: number, force: number) {
      if (!ctx) return;
      const now = ctx.currentTime;
      osc.frequency.setTargetAtTime(freqHz, now, 0.035);
      // Força abre o filtro (mais pressão) e aumenta a deriva, sem vibrato espacial.
      voice.frequency.setTargetAtTime(
        Math.min(4200, Math.max(700, freqHz * (1.6 + force * 2.2))),
        now,
        0.05,
      );
      driftGain.gain.setTargetAtTime(3 + force * 14, now, 0.05);
      out.gain.setTargetAtTime(0.05 + force * 0.15, now, 0.04);
    },
    stop() {
      if (!ctx) return;
      out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      window.setTimeout(() => {
        try {
          osc.stop();
          drift.stop();
        } catch {
          /* ok */
        }
      }, 220);
    },
  };
}

export type SampleKind =
  'rewind' | 'laser' | 'boom' | 'subdrop' | 'apito' | 'virada' | 'rimshot' | 'skank' | 'riser';

export function playSample(kind: SampleKind) {
  audioContext();
  const t = ctx!.currentTime;
  const out = ctx!.createGain();
  out.gain.value = 0.9;
  out.connect(master!);
  sendToEcho(out, 0.6);

  const tone = (
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    vol: number,
    at = t,
  ) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(out);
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
    const src = ctx!.createBufferSource();
    src.buffer = noiseBuffer(dur);
    const f = ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f).connect(g).connect(out);
    src.start(at);
    src.stop(at + dur + 0.05);
  };

  switch (kind) {
    case 'rewind':
      playRewind();
      break;
    case 'laser':
      tone('square', 1600, 200, 0.35, 0.12);
      break;
    case 'boom':
      tone('sine', 120, 32, 0.9, 0.6);
      noise(0.4, 0.18, 400);
      break;
    case 'subdrop':
      tone('sine', 220, 28, 1.4, 0.55);
      break;
    case 'apito':
      tone('sine', 2200, 2600, 0.28, 0.1);
      tone('sine', 2600, 2200, 0.28, 0.1, t + 0.3);
      break;
    case 'virada':
      for (let i = 0; i < 8; i++) noise(0.06, 0.1 + i * 0.02, 5000, 'highpass', t + i * 0.07);
      break;
    case 'rimshot':
      noise(0.05, 0.25, 3000, 'bandpass');
      tone('triangle', 800, 500, 0.06, 0.12);
      break;
    case 'skank':
      tone('square', 660, 660, 0.14, 0.1);
      tone('square', 880, 880, 0.14, 0.08);
      break;
    case 'riser':
      tone('sawtooth', 120, 1400, 1.1, 0.08);
      noise(1.1, 0.05, 6000, 'highpass');
      break;
  }
}
