import { useEffect, useRef, useState } from 'react';
import { PauseIcon, PlayIcon } from './icons';
import { VinylDisc } from './VinylDisc';
import { SynthTunePlayer, claimAudioFocus } from '../lib/audio';
import { formatTime } from '../lib/format';
import { lightAudioUrl } from '../lib/media';
import {
  PINNED_SEGMENT_SEC,
  clampSegmentStart,
  segmentEnd,
} from '../lib/pinnedSegment';
import type { Tune } from '../types';

/**
 * Escolher o trecho da música fixada, estilo Instagram: janela de 30s
 * arrastável sobre a faixa, com prévia tocando só o trecho em loop.
 */
export function PinnedMusicPicker({
  tune,
  initialStartSec = 0,
  onConfirm,
  onCancel,
}: {
  tune: Tune;
  initialStartSec?: number;
  onConfirm: (startSec: number) => void;
  onCancel: () => void;
}) {
  const [duration, setDuration] = useState(tune.durationSec || PINNED_SEGMENT_SEC);
  const [start, setStart] = useState(() => clampSegmentStart(initialStartSec, tune.durationSec));
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const synthRef = useRef<SynthTunePlayer | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const startRef = useRef(start);
  startRef.current = start;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  const stopPreview = () => {
    audioRef.current?.pause();
    synthRef.current?.pause();
    setPlaying(false);
  };

  // Saiu do seletor: prévia para junto.
  useEffect(
    () => () => {
      audioRef.current?.pause();
      synthRef.current?.pause();
    },
    [],
  );

  // Duração real do arquivo (a gravada na tune pode ser padrão).
  useEffect(() => {
    if (!tune.audioUrl) return;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = lightAudioUrl(tune.audioUrl) ?? tune.audioUrl;
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        setStart((s) => clampSegmentStart(s, audio.duration));
      }
    };
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.removeAttribute('src');
    };
  }, [tune.audioUrl]);

  const togglePreview = () => {
    if (playing) {
      stopPreview();
      return;
    }
    claimAudioFocus('pinned');
    const from = startRef.current;
    if (tune.audioUrl) {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = from;
      audio.ontimeupdate = () => {
        if (audio.currentTime >= segmentEnd(startRef.current, durationRef.current)) {
          audio.currentTime = startRef.current; // prévia em loop no trecho
        }
      };
      void audio.play().catch(() => setPlaying(false));
    } else {
      if (!synthRef.current) synthRef.current = new SynthTunePlayer(tune.seed, duration);
      synthRef.current.seek(from);
      synthRef.current.play();
    }
    setPlaying(true);
  };

  // Tune sintetizada: volta pro início do trecho ao passar do fim.
  useEffect(() => {
    if (!playing || tune.audioUrl) return;
    const id = window.setInterval(() => {
      const synth = synthRef.current;
      if (synth && synth.positionSec >= segmentEnd(startRef.current, durationRef.current)) {
        synth.seek(startRef.current);
        synth.play();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [playing, tune.audioUrl]);

  const moveToClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track || duration <= PINNED_SEGMENT_SEC) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    // O toque marca o centro da janela de 30s.
    setStart(clampSegmentStart(ratio * duration - PINNED_SEGMENT_SEC / 2, duration));
  };

  const end = segmentEnd(start, duration);
  const windowLeft = duration > 0 ? (start / duration) * 100 : 0;
  const windowWidth = duration > 0 ? Math.min(100, (PINNED_SEGMENT_SEC / duration) * 100) : 100;
  // Barrinhas da faixa: alturas determinísticas a partir da seed da tune.
  const bars = Array.from({ length: 48 }, (_, i) => {
    const x = Math.sin((tune.seed + i * 7) * 12.9898) * 43758.5453;
    return 22 + (x - Math.floor(x)) * 78;
  });

  return (
    <div className="pinned-picker">
      <div className="pinned-picker-head">
        <VinylDisc coverUrl={tune.coverUrl} hue={tune.coverHue} size={40} spinning={playing} />
        <span className="list-row-main">
          <strong>{tune.title}</strong>
          <small>
            Trecho de {Math.round(end - start)}s • {formatTime(start)} – {formatTime(end)}
          </small>
        </span>
        <button
          type="button"
          className="round-btn round-btn--accent"
          onClick={togglePreview}
          aria-label={playing ? 'Pausar prévia' : 'Ouvir trecho'}
        >
          {playing ? <PauseIcon size={17} /> : <PlayIcon size={17} />}
        </button>
      </div>

      <div
        ref={trackRef}
        className="pinned-picker-track"
        role="slider"
        aria-label="Início do trecho"
        aria-valuemin={0}
        aria-valuemax={Math.round(Math.max(0, duration - PINNED_SEGMENT_SEC))}
        aria-valuenow={Math.round(start)}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          moveToClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0) moveToClientX(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setStart((s) => clampSegmentStart(s - 5, duration));
          if (e.key === 'ArrowRight') setStart((s) => clampSegmentStart(s + 5, duration));
        }}
      >
        <div className="pinned-picker-bars" aria-hidden="true">
          {bars.map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
        <div
          className="pinned-picker-window"
          style={{ left: `${windowLeft}%`, width: `${windowWidth}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="pinned-picker-times" aria-hidden="true">
        <span>0:00</span>
        <span>{formatTime(duration)}</span>
      </div>

      <div className="pinned-picker-actions">
        <button type="button" className="btn btn--ghost btn--small" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn--primary btn--small"
          onClick={() => {
            stopPreview();
            onConfirm(Math.round(start * 10) / 10);
          }}
        >
          Fixar trecho
        </button>
      </div>
    </div>
  );
}
