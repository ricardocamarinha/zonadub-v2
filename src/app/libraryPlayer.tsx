import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SynthTunePlayer, claimAudioFocus, registerAudioFocus } from '../lib/audio';
import { pickNextIndex, type RepeatMode } from '../lib/libraryQueue';
import { lightAudioUrl } from '../lib/media';

export type { RepeatMode };
import type { Tune } from '../types';

interface LibraryPlayer {
  queue: Tune[];
  queueLabel: string;
  index: number;
  current: Tune | null;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Toca a tune da lista e faz da lista a fila (aba Minhas/Salvas/Para você). */
  playQueue: (tunes: Tune[], startIndex: number, label: string) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  /** Para e limpa a fila (barra flutuante some). */
  close: () => void;
}

const LibraryPlayerContext = createContext<LibraryPlayer | null>(null);

/**
 * Progresso em contexto separado: o tick de posição (4x/s tocando) só
 * re-renderiza quem mostra a barra (player da Biblioteca e barrinha
 * flutuante), não o Mixer inteiro nem os cards de playlist.
 */
export interface LibraryProgress {
  position: number;
  duration: number;
}

const LibraryProgressContext = createContext<LibraryProgress>({ position: 0, duration: 0 });

/**
 * Player da Biblioteca: vive fora das abas, então a música continua
 * tocando ao navegar (barra flutuante abaixo do header) e a fila é a
 * lista da aba de onde a tune foi tocada.
 */
export function LibraryPlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Tune[]>([]);
  const [queueLabel, setQueueLabel] = useState('');
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');

  const synthRef = useRef<SynthTunePlayer | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const historyRef = useRef<number[]>([]);
  const playedRef = useRef<Set<number>>(new Set());
  // Espelho para os callbacks de fim de música não pegarem estado velho.
  const stateRef = useRef({ queue, index, shuffle, repeat, playing, position });
  stateRef.current = { queue, index, shuffle, repeat, playing, position };

  const current = index >= 0 ? (queue[index] ?? null) : null;

  const pauseEngine = useCallback(() => {
    synthRef.current?.pause();
    audioRef.current?.pause();
    setPlaying(false);
  }, []);

  // Outro grupo começou a tocar (deck, feed, música fixada): pausa aqui.
  useEffect(() => registerAudioFocus('library-player', 'library', pauseEngine), [pauseEngine]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!stateRef.current.playing) return;
      if (audioRef.current) setPosition(audioRef.current.currentTime);
      else if (synthRef.current) setPosition(synthRef.current.positionSec);
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const startTune = useCallback((tunes: Tune[], tuneIndex: number, label: string) => {
    const tune = tunes[tuneIndex];
    if (!tune) return;
    claimAudioFocus('library');
    synthRef.current?.stop();
    synthRef.current = null;
    audioRef.current?.pause();

    setQueue(tunes);
    setQueueLabel(label);
    setIndex(tuneIndex);
    setPosition(0);
    setDuration(tune.durationSec);
    playedRef.current.add(tuneIndex);

    if (tune.audioUrl) {
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.preload = 'none'; // só baixa quando dá play
      // Entrega leve (MP3 128k); se falhar, cai pra URL original.
      audio.src = lightAudioUrl(tune.audioUrl) ?? tune.audioUrl;
      audio.onerror = () => {
        if (tune.audioUrl && audio.src !== tune.audioUrl) {
          audio.src = tune.audioUrl;
          void audio.play().catch(() => setPlaying(false));
        }
      };
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(Math.round(audio.duration));
        }
      };
      audio.onended = () => handleEndedRef.current();
      void audio.play().catch(() => setPlaying(false));
    } else {
      const synth = new SynthTunePlayer(tune.seed, tune.durationSec);
      synth.onEnded = () => handleEndedRef.current();
      synthRef.current = synth;
      synth.play();
    }
    setPlaying(true);
  }, []);

  const advance = useCallback(
    (manual: boolean) => {
      const s = stateRef.current;
      const nextIndex = pickNextIndex({
        length: s.queue.length,
        index: s.index,
        shuffle: s.shuffle,
        repeat: s.repeat,
        manual,
        played: playedRef.current,
      });
      if (nextIndex === null) {
        // Fim da fila sem repetir: para na última, barra continua pausada.
        if (s.queue.length && s.index >= 0) {
          pauseEngine();
          setPosition(0);
        }
        return;
      }
      if (s.shuffle && s.repeat === 'all' && playedRef.current.size >= s.queue.length) {
        playedRef.current = new Set([s.index]);
      }
      historyRef.current.push(s.index);
      startTune(s.queue, nextIndex, queueLabelRef.current);
    },
    [pauseEngine, startTune],
  );

  const queueLabelRef = useRef(queueLabel);
  queueLabelRef.current = queueLabel;

  const handleEnded = useCallback(() => {
    const s = stateRef.current;
    if (s.repeat === 'one' && s.index >= 0) {
      startTune(s.queue, s.index, queueLabelRef.current);
      return;
    }
    advance(false);
  }, [advance, startTune]);
  const handleEndedRef = useRef(handleEnded);
  handleEndedRef.current = handleEnded;

  const playQueue = useCallback(
    (tunes: Tune[], startIndex: number, label: string) => {
      historyRef.current = [];
      playedRef.current = new Set();
      startTune(tunes, startIndex, label);
    },
    [startTune],
  );

  const togglePlay = useCallback(() => {
    const s = stateRef.current;
    const tune = s.queue[s.index];
    if (!tune) return;
    if (s.playing) {
      pauseEngine();
      return;
    }
    claimAudioFocus('library');
    if (tune.audioUrl) {
      const audio = audioRef.current;
      if (!audio || !audio.src) {
        startTune(s.queue, s.index, queueLabelRef.current);
        return;
      }
      if (audio.ended) audio.currentTime = 0;
      void audio.play().catch(() => setPlaying(false));
    } else {
      const synth = synthRef.current;
      if (!synth) {
        startTune(s.queue, s.index, queueLabelRef.current);
        return;
      }
      synth.play(); // retoma do ponto pausado; no fim, recomeça
    }
    setPlaying(true);
  }, [pauseEngine, startTune]);

  const prev = useCallback(() => {
    const s = stateRef.current;
    if (!s.queue.length || s.index < 0) return;
    // Já passou de 3s: voltar reinicia a música, como nos players de sempre.
    if (s.position > 3) {
      startTune(s.queue, s.index, queueLabelRef.current);
      return;
    }
    const previous = historyRef.current.pop();
    if (previous !== undefined) {
      startTune(s.queue, previous, queueLabelRef.current);
    } else if (s.index > 0) {
      startTune(s.queue, s.index - 1, queueLabelRef.current);
    } else {
      startTune(s.queue, s.index, queueLabelRef.current);
    }
  }, [startTune]);

  const seek = useCallback((sec: number) => {
    if (audioRef.current?.src) audioRef.current.currentTime = sec;
    else synthRef.current?.seek(sec);
    setPosition(sec);
  }, []);

  const close = useCallback(() => {
    synthRef.current?.stop();
    synthRef.current = null;
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.removeAttribute('src');
    setQueue([]);
    setQueueLabel('');
    setIndex(-1);
    setPlaying(false);
    setPosition(0);
    setDuration(0);
    historyRef.current = [];
    playedRef.current = new Set();
  }, []);

  const player = useMemo<LibraryPlayer>(
    () => ({
      queue,
      queueLabel,
      index,
      current,
      playing,
      shuffle,
      repeat,
      playQueue,
      togglePlay,
      next: () => advance(true),
      prev,
      seek,
      toggleShuffle: () => setShuffle((v) => !v),
      cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
      close,
    }),
    [
      queue,
      queueLabel,
      index,
      current,
      playing,
      shuffle,
      repeat,
      playQueue,
      togglePlay,
      advance,
      prev,
      seek,
      close,
    ],
  );

  const progress = useMemo<LibraryProgress>(
    () => ({ position, duration: current ? duration || current.durationSec : 0 }),
    [position, duration, current],
  );

  return (
    <LibraryPlayerContext.Provider value={player}>
      <LibraryProgressContext.Provider value={progress}>{children}</LibraryProgressContext.Provider>
    </LibraryPlayerContext.Provider>
  );
}

export function useLibraryPlayer(): LibraryPlayer {
  const player = useContext(LibraryPlayerContext);
  if (!player) throw new Error('useLibraryPlayer precisa estar dentro de <LibraryPlayerProvider>');
  return player;
}

export function useLibraryProgress(): LibraryProgress {
  return useContext(LibraryProgressContext);
}
