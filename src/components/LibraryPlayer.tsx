import { useEffect, useState } from 'react';
import { useLibraryPlayer, useLibraryProgress } from '../app/libraryPlayer';
import { useApp } from '../app/store';
import { formatTime } from '../lib/format';
import { shouldShowLibraryPlayerBar } from '../lib/libraryBar';
import type { Tune } from '../types';
import { VinylDisc } from './VinylDisc';
import { VertenteChip } from './Vertente';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShuffleIcon, XIcon } from './icons';

/**
 * Player completo no topo da Biblioteca: disquinho girando, progresso e
 * controles (aleatório, voltar, play grande no meio, próxima, repetir).
 * Sem fila ativa, mostra a primeira tune da lista e o play começa por ela.
 */
export function LibraryPlayerCard({
  listTunes,
  listLabel,
}: {
  listTunes: Tune[];
  listLabel: string;
}) {
  const player = useLibraryPlayer();
  const progress = useLibraryProgress();
  const preview = player.current ?? listTunes[0] ?? null;
  const isQueue = Boolean(player.current);
  const duration = isQueue ? progress.duration : (preview?.durationSec ?? 0);
  const position = isQueue ? Math.min(progress.position, duration) : 0;

  const toggle = () => {
    if (isQueue) player.togglePlay();
    else if (preview) player.playQueue(listTunes, 0, listLabel);
  };

  return (
    <section className="library-player" aria-label="Player da biblioteca">
      <div className="library-player-head">
        <VinylDisc
          coverUrl={preview?.coverUrl}
          hue={preview?.coverHue ?? 140}
          size={64}
          spinning={player.playing}
        />
        <div className="library-player-info">
          <span className="tune-title-row">
            <VertenteChip vertente={preview?.vertente} />
            <strong>{preview?.title ?? 'Nenhuma tune aqui ainda'}</strong>
          </span>
          <small>
            {preview
              ? `${preview.artist}${isQueue && player.queueLabel ? ` • fila: ${player.queueLabel}` : ''}`
              : 'Salva uma tune do feed pra ouvir aqui'}
          </small>
        </div>
      </div>

      <div className="library-player-progress">
        <span>{formatTime(position)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(duration, 1)}
          step={0.1}
          value={position}
          disabled={!isQueue}
          onChange={(e) => player.seek(Number(e.target.value))}
          aria-label="Posição da música"
        />
        <span>{formatTime(duration)}</span>
      </div>

      <div className="library-player-controls">
        <button
          type="button"
          className={`player-toggle${player.shuffle ? ' is-active' : ''}`}
          aria-pressed={player.shuffle}
          aria-label={player.shuffle ? 'Desligar aleatório' : 'Tocar em ordem aleatória'}
          onClick={player.toggleShuffle}
        >
          <ShuffleIcon size={20} />
        </button>
        <button
          type="button"
          className="player-step"
          aria-label="Música anterior"
          disabled={!isQueue}
          onClick={player.prev}
        >
          <PrevIcon size={26} />
        </button>
        <button
          type="button"
          className="round-btn round-btn--big round-btn--accent library-player-play play-btn"
          aria-label={player.playing ? 'Pausar' : 'Tocar'}
          disabled={!preview}
          onClick={toggle}
        >
          {player.playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
        </button>
        <button
          type="button"
          className="player-step"
          aria-label="Próxima música"
          disabled={!isQueue}
          onClick={player.next}
        >
          <NextIcon size={26} />
        </button>
        <button
          type="button"
          className={`player-toggle${player.repeat !== 'off' ? ' is-active' : ''}`}
          aria-pressed={player.repeat !== 'off'}
          aria-label={
            player.repeat === 'off'
              ? 'Repetir a fila'
              : player.repeat === 'all'
                ? 'Repetir esta música'
                : 'Desligar repetição'
          }
          onClick={player.cycleRepeat}
        >
          <RepeatIcon size={20} />
          {player.repeat === 'one' && <span className="player-toggle-badge">1</span>}
        </button>
      </div>
    </section>
  );
}

/**
 * Barra fina flutuante abaixo do header enquanto há música do player
 * da Biblioteca ativa — menos dentro da própria Biblioteca, onde o
 * player completo já está na tela. Tocar nela volta pra Biblioteca.
 */
export function LibraryPlayerBar() {
  const player = useLibraryPlayer();
  const progressState = useLibraryProgress();
  const { openLibrary, tab, mixerPart, profileUid } = useApp();
  const tune = player.current;
  const visible = shouldShowLibraryPlayerBar({
    hasCurrent: Boolean(tune),
    tab,
    mixerPart,
    profileUid,
  });

  // Mantém a última tune montada por um instante para a barra sair
  // suavemente ao entrar na Biblioteca (ou ao fechar o player).
  const [renderedTune, setRenderedTune] = useState<Tune | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (visible && tune) {
      setRenderedTune(tune);
      setLeaving(false);
      return;
    }
    if (!renderedTune) return;
    setLeaving(true);
    const id = window.setTimeout(() => {
      setRenderedTune(null);
      setLeaving(false);
    }, 180);
    return () => window.clearTimeout(id);
  }, [visible, tune, renderedTune]);

  // A barra empurra o conteúdo só onde ela aparece; ao voltar para a
  // Biblioteca o espaço é liberado com a transição do layout.
  useEffect(() => {
    document.documentElement.style.setProperty('--player-bar-h', visible ? '56px' : '0px');
    return () => document.documentElement.style.setProperty('--player-bar-h', '0px');
  }, [visible]);

  if (!renderedTune) return null;
  const progress =
    progressState.duration > 0
      ? Math.min(100, (progressState.position / progressState.duration) * 100)
      : 0;

  return (
    <div
      className={`library-bar${leaving ? ' is-leaving' : ''}`}
      role="region"
      aria-label="Tocando da biblioteca"
      aria-hidden={leaving}
    >
      <button
        type="button"
        className="library-bar-main"
        onClick={openLibrary}
        disabled={leaving}
        aria-label={`Abrir a biblioteca — tocando ${renderedTune.title}`}
      >
        <VinylDisc
          coverUrl={renderedTune.coverUrl}
          hue={renderedTune.coverHue}
          size={32}
          spinning={player.playing}
        />
        <span className="library-bar-text">
          <span className="tune-title-row">
            <VertenteChip vertente={renderedTune.vertente} />
            <strong>{renderedTune.title}</strong>
          </span>
          <small>{renderedTune.artist}</small>
        </span>
      </button>
      <button
        type="button"
        className="library-bar-btn"
        aria-label="Música anterior"
        disabled={leaving}
        onClick={player.prev}
      >
        <PrevIcon size={20} />
      </button>
      <button
        type="button"
        className="library-bar-btn library-bar-btn--play play-btn"
        aria-label={player.playing ? 'Pausar' : 'Tocar'}
        disabled={leaving}
        onClick={player.togglePlay}
      >
        {player.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
      </button>
      <button
        type="button"
        className="library-bar-btn"
        aria-label="Próxima música"
        disabled={leaving}
        onClick={player.next}
      >
        <NextIcon size={20} />
      </button>
      <button
        type="button"
        className="library-bar-btn library-bar-btn--close"
        aria-label="Parar e fechar o player"
        disabled={leaving}
        onClick={player.close}
      >
        <XIcon size={16} />
      </button>
      <span className="library-bar-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
    </div>
  );
}
