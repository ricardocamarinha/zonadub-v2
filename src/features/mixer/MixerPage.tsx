import { useEffect, useMemo, useRef, useState } from 'react';
import { useLibraryPlayer } from '../../app/libraryPlayer';
import { nextId, useApp } from '../../app/store';
import { demoTunes } from '../../data/demo';
import {
  SynthTunePlayer,
  audioContext,
  claimAudioFocus,
  registerAudioFocus,
  decodeAudioFile,
  playRewind,
  playSample,
  setEchoAmount,
  startImportedSiren,
  startSiren,
  startVariableSiren,
  type SampleKind,
  type SirenKind,
} from '../../lib/audio';
import { formatTime, normalizeSearch } from '../../lib/format';
import { uploadOrDataUrl } from '../../lib/upload';
import type { Tune } from '../../types';
import {
  BookmarkIcon,
  ChevronLeftIcon,
  DiscIcon,
  DotsIcon,
  PauseIcon,
  PlayIcon,
  RewindIcon,
  SearchIcon,
  SendIcon,
  TrashIcon,
} from '../../components/icons';
import { PlaylistCover } from '../../components/PlaylistUI';
import { LibraryPlayerCard } from '../../components/LibraryPlayer';
import { UploadArea } from '../../components/UploadArea';

function fileBaseName(file: File): string {
  return file.name.replace(/\.[^.]+$/, '').trim() || 'Sem título';
}

function audioDurationSec(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () =>
      resolve(
        Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration) : 180,
      );
    audio.onerror = () => resolve(180);
    audio.src = dataUrl;
  });
}

function Deck({ label, tune, crossGain }: { label: 'A' | 'B'; tune: Tune; crossGain: number }) {
  const playerRef = useRef<SynthTunePlayer | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [pitch, setPitch] = useState(1);
  const [rewinding, setRewinding] = useState(false);

  // Trocar de tune para o deck e zera a posição.
  useEffect(() => {
    playerRef.current?.stop();
    playerRef.current = null;
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
    setPosition(0);
  }, [tune.id]);

  // Tick de progresso só enquanto o deck toca (parado não acorda nada).
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (audioRef.current) setPosition(audioRef.current.currentTime);
      else if (playerRef.current) setPosition(playerRef.current.positionSec);
    }, 200);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (playerRef.current) playerRef.current.gain.gain.value = volume * crossGain;
    if (audioRef.current) audioRef.current.volume = Math.min(1, volume * crossGain);
  }, [volume, crossGain]);

  useEffect(() => {
    if (playerRef.current) playerRef.current.rate = pitch;
    if (audioRef.current) audioRef.current.playbackRate = pitch;
  }, [pitch]);

  useEffect(
    () => () => {
      playerRef.current?.stop();
      audioRef.current?.pause();
    },
    [],
  );

  // Outro grupo tocando (biblioteca/feed/fixada) pausa este deck.
  // Deck A e B são o mesmo grupo: um não pausa o outro na mixagem.
  useEffect(
    () =>
      registerAudioFocus(`deck-${label}`, 'decks', () => {
        playerRef.current?.pause();
        audioRef.current?.pause();
        setPlaying(false);
      }),
    [label],
  );

  const ensurePlayer = () => {
    if (tune.audioUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio(tune.audioUrl);
        audioRef.current.onended = () => setPlaying(false);
      }
      return audioRef.current;
    }
    if (!playerRef.current) {
      playerRef.current = new SynthTunePlayer(tune.seed, tune.durationSec);
      playerRef.current.gain.gain.value = volume * crossGain;
      playerRef.current.rate = pitch;
    }
    return playerRef.current;
  };

  const togglePlay = () => {
    const player = ensurePlayer();
    if (playing) {
      player.pause(); // guarda o ponto: o próximo play retoma daqui
      setPlaying(false);
    } else {
      claimAudioFocus('decks');
      if (player instanceof HTMLAudioElement) void player.play();
      else player.play();
      setPlaying(true);
    }
  };

  const rewind = () => {
    const player = ensurePlayer();
    playRewind(); // volta de trás pra frente com cauda de eco
    setRewinding(true);
    window.setTimeout(() => setRewinding(false), 550);
    // Para no início: não retoma sozinho, a pessoa dá play de novo.
    player.pause();
    if (player instanceof HTMLAudioElement) player.currentTime = 0;
    else player.seek(0);
    setPlaying(false);
    setPosition(0);
  };

  const seek = (sec: number) => {
    const player = ensurePlayer();
    if (player instanceof HTMLAudioElement) player.currentTime = sec;
    else player.seek(sec);
    setPosition(sec);
  };

  return (
    <section className="deck" aria-label={`Deck ${label}`}>
      <div className="deck-head">
        <span className="deck-label">{label}</span>
        <div className="deck-track">
          <strong>{tune.title}</strong>
          <small>{tune.artist}</small>
        </div>
      </div>
      <div
        className={`deck-disc${playing ? ' is-spinning' : ''}${rewinding ? ' is-rewinding' : ''}`}
        style={
          tune.coverUrl
            ? {
                backgroundImage: `url(${tune.coverUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                background: `conic-gradient(from 20deg, hsl(${tune.coverHue} 70% 45%), #111 40%, hsl(${tune.coverHue} 70% 35%) 70%, #111)`,
              }
        }
        aria-hidden="true"
      >
        <DiscIcon size={40} />
      </div>
      <div className="deck-transport">
        <button
          type="button"
          className="round-btn"
          onClick={rewind}
          aria-label={`Rewind do Deck ${label} (volta ao início com eco)`}
        >
          <RewindIcon size={20} />
        </button>
        <button
          type="button"
          className="round-btn round-btn--big round-btn--accent"
          onClick={togglePlay}
          aria-label={playing ? `Pausar Deck ${label}` : `Tocar Deck ${label}`}
        >
          {playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
        </button>
      </div>
      <span className="deck-time">
        {formatTime(position)} / {formatTime(tune.durationSec)}
      </span>
      <label className="slider-row">
        <span>Posição</span>
        <input
          type="range"
          min={0}
          max={tune.durationSec}
          value={Math.min(position, tune.durationSec)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={`Posição da tune no Deck ${label}`}
        />
      </label>
      <label className="slider-row">
        Volume
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label={`Volume do Deck ${label}`}
        />
      </label>
      <label className="slider-row">
        Pitch
        <input
          type="range"
          min={0.85}
          max={1.15}
          step={0.01}
          value={pitch}
          onChange={(e) => setPitch(Number(e.target.value))}
          aria-label={`Pitch do Deck ${label}`}
        />
      </label>
    </section>
  );
}

const SIRENS: { kind: SirenKind; label: string }[] = [
  { kind: 'dub', label: 'Dub Siren' },
  { kind: 'classic', label: 'Classic Siren' },
  { kind: 'space', label: 'Sweep Siren' },
  { kind: 'horn', label: 'Air Horn' },
];

const SAMPLES: { kind: SampleKind; label: string }[] = [
  { kind: 'rewind', label: 'Rewind' },
  { kind: 'laser', label: 'Laser' },
  { kind: 'boom', label: 'Boom' },
  { kind: 'subdrop', label: 'Sub Drop' },
  { kind: 'apito', label: 'Apito' },
  { kind: 'virada', label: 'Virada' },
  { kind: 'rimshot', label: 'Rimshot' },
  { kind: 'skank', label: 'Skank Stab' },
  { kind: 'riser', label: 'Riser' },
];

function SirensView({ hidden }: { hidden: boolean }) {
  const { showToast, me, customSirens, addCustomSiren, removeCustomSiren } = useApp();
  const [mode, setMode] = useState<'hold' | 'toggle'>('hold');
  const [active, setActive] = useState<Set<string>>(new Set());
  const stoppers = useRef<Map<string, () => void>>(new Map());
  // Buffers decodificados das sirenes salvas no store (audioUrl), por id.
  const [sirenBuffers, setSirenBuffers] = useState<Record<string, AudioBuffer>>({});
  const sirenLoadAttempted = useRef<Set<string>>(new Set());
  const [pendingSiren, setPendingSiren] = useState<{ file: File; name: string } | null>(null);
  const [importingSiren, setImportingSiren] = useState(false);
  const [freq, setFreq] = useState(440);
  const [xyActive, setXyActive] = useState(false);
  const [xyPos, setXyPos] = useState({ x: 50, y: 50 });
  const variableRef = useRef<ReturnType<typeof startVariableSiren> | null>(null);

  const stopSiren = (id: string) => {
    stoppers.current.get(id)?.();
    stoppers.current.delete(id);
    setActive((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };
  const startOne = (id: string, start: () => (() => void) | null) => {
    if (stoppers.current.has(id)) return;
    const stop = start();
    if (!stop) return; // ex.: sirene importada ainda carregando o buffer
    stoppers.current.set(id, stop);
    setActive((prev) => new Set(prev).add(id));
  };
  const padHandlers = (id: string, start: () => (() => void) | null) => ({
    onPointerDown: () => {
      if (mode === 'hold') startOne(id, start);
      else if (active.has(id)) stopSiren(id);
      else startOne(id, start);
    },
    onPointerUp: () => mode === 'hold' && stopSiren(id),
    onPointerLeave: () => mode === 'hold' && stopSiren(id),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const stopAll = () => {
    [...stoppers.current.keys()].forEach(stopSiren);
    variableRef.current?.stop();
    variableRef.current = null;
    setXyActive(false);
  };

  useEffect(() => {
    const stoppersMap = stoppers.current;
    return () => {
      stoppersMap.forEach((stop) => stop());
      variableRef.current?.stop();
    };
  }, []);

  // Baixa e decodifica o áudio das sirenes salvas (URL do Storage com
  // Firebase, data URL no demo) pra tocar no pad. Cada id tenta uma vez;
  // a recém-importada já entra com buffer pronto e não baixa de novo.
  useEffect(() => {
    customSirens.forEach((siren) => {
      if (sirenBuffers[siren.id] || sirenLoadAttempted.current.has(siren.id)) return;
      sirenLoadAttempted.current.add(siren.id);
      void (async () => {
        try {
          const response = await fetch(siren.audioUrl);
          if (!response.ok) throw new Error('download falhou');
          const buffer = await audioContext().decodeAudioData(await response.arrayBuffer());
          setSirenBuffers((prev) => ({ ...prev, [siren.id]: buffer }));
        } catch {
          showToast(`Não consegui carregar a sirene “${siren.name}”.`);
        }
      })();
    });
  }, [customSirens, sirenBuffers, showToast]);

  const handleAddSiren = async () => {
    if (!pendingSiren || importingSiren) return;
    setImportingSiren(true);
    try {
      let buffer: AudioBuffer;
      try {
        buffer = await decodeAudioFile(pendingSiren.file);
      } catch {
        showToast('Não consegui ler esse áudio. Tenta outro arquivo.');
        return;
      }
      const name = pendingSiren.name.trim() || fileBaseName(pendingSiren.file);
      // Com Firebase sobe pro Storage e salva a URL no store; no demo,
      // o mesmo caminho com data URL local.
      let audioUrl: string;
      try {
        audioUrl = await uploadOrDataUrl(me?.uid, 'tunes', pendingSiren.file);
      } catch {
        showToast('Não consegui enviar a sirene. Tenta de novo.');
        return;
      }
      const id = nextId('siren');
      sirenLoadAttempted.current.add(id);
      setSirenBuffers((prev) => ({ ...prev, [id]: buffer }));
      addCustomSiren({ id, name, audioUrl });
      setPendingSiren(null);
      showToast(`Sirene “${name}” adicionada!`);
    } finally {
      setImportingSiren(false);
    }
  };

  const handleRemoveSiren = (siren: { id: string; name: string }) => {
    stopSiren(siren.id);
    removeCustomSiren(siren.id);
    showToast(`Sirene “${siren.name}” excluída.`);
  };

  const handleXy = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const hz = Math.round(60 + x * (1200 - 60));
    setFreq(hz);
    setXyPos({ x: x * 100, y: y * 100 });
    if (!variableRef.current) variableRef.current = startVariableSiren();
    variableRef.current.update(hz, 1 - y);
    setXyActive(true);
  };

  return (
    <section className="sirens mixer-part" aria-label="Sirenes e samples" hidden={hidden}>
      <div className="mixer-section-head">
        <h2 className="page-title">Sirenes</h2>
        <button type="button" className="btn btn--danger btn--small" onClick={stopAll}>
          Parar tudo
        </button>
      </div>
      <div className="segmented" role="tablist" aria-label="Como tocar a sirene">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'hold'}
          className={mode === 'hold' ? 'is-active' : ''}
          onClick={() => {
            stopAll();
            setMode('hold');
          }}
        >
          Segurar pra tocar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'toggle'}
          className={mode === 'toggle' ? 'is-active' : ''}
          onClick={() => {
            stopAll();
            setMode('toggle');
          }}
        >
          Toque liga/desliga
        </button>
      </div>

      <div className="siren-pads">
        {SIRENS.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            className={`siren-pad${active.has(kind) ? ' is-active' : ''}`}
            aria-pressed={active.has(kind)}
            {...padHandlers(kind, () => startSiren(kind))}
          >
            {label}
          </button>
        ))}
        {customSirens.map((siren) => (
          <div key={siren.id} className="custom-siren">
            <button
              type="button"
              className={`siren-pad siren-pad--custom${active.has(siren.id) ? ' is-active' : ''}`}
              aria-pressed={active.has(siren.id)}
              {...padHandlers(siren.id, () => {
                const buffer = sirenBuffers[siren.id];
                if (!buffer) {
                  showToast('Sirene ainda carregando…');
                  return null;
                }
                return startImportedSiren(buffer);
              })}
            >
              {siren.name}
            </button>
            <button
              type="button"
              className="custom-siren-remove"
              aria-label={`Excluir sirene ${siren.name}`}
              onClick={() => handleRemoveSiren(siren)}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <section aria-label="Importar minha sirene" className="mixer-import">
        <h3 className="section-label">Minha sirene</h3>
        <UploadArea
          accept="audio/*"
          kind="audio"
          hint="Importar sirene do celular"
          file={pendingSiren?.file ?? null}
          onRemove={() => setPendingSiren(null)}
          onFile={(file) => setPendingSiren({ file, name: fileBaseName(file) })}
        />
        {pendingSiren && (
          <form
            className="form mixer-import-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddSiren();
            }}
          >
            <label>
              Nome da sirene
              <input
                value={pendingSiren.name}
                onChange={(e) => setPendingSiren({ ...pendingSiren, name: e.target.value })}
                required
                autoFocus
              />
            </label>
            <div className="mixer-import-actions">
              <button type="submit" className="btn btn--primary" disabled={importingSiren}>
                {importingSiren ? 'Adicionando…' : 'Adicionar sirene'}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setPendingSiren(null)}
                disabled={importingSiren}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>

      <section aria-label="Sirene de frequência variável">
        <h3 className="section-label">
          Sirene variável — {freq} Hz {xyActive ? '(tocando)' : ''}
        </h3>
        <div
          className="xy-pad"
          role="slider"
          aria-label="Arraste para mudar a frequência e a força da sirene"
          aria-valuemin={60}
          aria-valuemax={1200}
          aria-valuenow={freq}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            handleXy(e);
          }}
          onPointerMove={(e) => xyActive && handleXy(e)}
          onPointerUp={() => {
            variableRef.current?.stop();
            variableRef.current = null;
            setXyActive(false);
          }}
        >
          <span className="xy-marker" style={{ left: `${xyPos.x}%`, top: `${xyPos.y}%` }} />
          <span className="xy-hint">← grave • agudo → • força pra cima</span>
        </div>
      </section>

      <section aria-label="Samples">
        <h3 className="section-label">Samples</h3>
        <div className="sample-grid">
          {SAMPLES.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              className="sample-pad"
              onClick={() => playSample(kind)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </section>
  );
}

export default function MixerPage() {
  const {
    savedTunes,
    recommendedTunes,
    showToast,
    mixerPart: part,
    setMixerPart: setPart,
    importedTunes,
    addImportedTune: saveImportedTune,
    playlists,
    savedPlaylistIds,
    me,
    users,
    setPlaylistTune,
    removeTuneFromPlaylist,
    deletePlaylist,
    toggleSavePlaylist,
    setSendTarget,
  } = useApp();
  const libraryPlayer = useLibraryPlayer();
  const [deckA, setDeckA] = useState<Tune>(demoTunes[0]);
  const [deckB, setDeckB] = useState<Tune>(demoTunes[2]);
  const [crossfader, setCrossfader] = useState(0);
  const [echo, setEcho] = useState(0.35);
  const [libraryTab, setLibraryTab] = useState<'mine' | 'saved' | 'foryou' | 'playlists'>('saved');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [confirmDeletePlaylist, setConfirmDeletePlaylist] = useState(false);
  const [query, setQuery] = useState('');
  const [pendingTune, setPendingTune] = useState<{ file: File; title: string } | null>(null);
  const [importingTune, setImportingTune] = useState(false);

  const visiblePlaylists = playlists.filter(
    (pl) => pl.ownerUid === me?.uid || savedPlaylistIds.has(pl.id),
  );
  const selectedPlaylist =
    libraryTab === 'playlists'
      ? (playlists.find((pl) => pl.id === selectedPlaylistId) ?? null)
      : null;

  const library = useMemo(() => {
    const source =
      libraryTab === 'playlists'
        ? (selectedPlaylist?.tunes ?? [])
        : libraryTab === 'mine'
        ? importedTunes
        : libraryTab === 'saved'
          ? savedTunes.length
            ? savedTunes
            : demoTunes.slice(0, 2)
          : // Para você: tunes recomendadas do feed; demo completa se faltar.
            [...recommendedTunes, ...demoTunes];
    const unique = [...new Map(source.map((t) => [t.id, t])).values()];
    const q = normalizeSearch(query);
    return unique.filter((t) => !q || normalizeSearch(`${t.title} ${t.artist}`).includes(q));
  }, [libraryTab, selectedPlaylist, importedTunes, savedTunes, recommendedTunes, query]);

  const addImportedTune = async () => {
    if (!pendingTune || importingTune) return;
    setImportingTune(true);
    try {
      // Com Firebase sobe pro Storage antes de entrar na biblioteca;
      // no demo segue data URL local, como antes. (Sem capa neste fluxo.)
      let audioUrl: string;
      try {
        audioUrl = await uploadOrDataUrl(me?.uid, 'tunes', pendingTune.file);
      } catch {
        showToast('Não consegui enviar a tune. Tenta de novo.');
        return;
      }
      const durationSec = await audioDurationSec(audioUrl);
      const title = pendingTune.title.trim() || fileBaseName(pendingTune.file);
      const tune: Tune = {
        id: nextId('tune'),
        title,
        artist: 'Importada do celular',
        durationSec,
        seed: Math.floor(Math.random() * 20) + 1,
        audioUrl,
        coverHue: (title.length * 47) % 360,
      };
      saveImportedTune(tune);
      setPendingTune(null);
      setLibraryTab('mine');
      showToast(`Tune “${title}” na biblioteca!`);
    } catch {
      showToast('Não consegui ler esse áudio. Tenta outro arquivo.');
    } finally {
      setImportingTune(false);
    }
  };

  const loadOnDeck = (deck: 'A' | 'B', tune: Tune) => {
    if (deck === 'A') setDeckA(tune);
    else setDeckB(tune);
    showToast(`“${tune.title}” carregada no Deck ${deck}`);
  };

  const gainA = Math.cos(((crossfader + 1) / 2) * (Math.PI / 2));
  const gainB = Math.cos(((1 - crossfader) / 2) * (Math.PI / 2));

  return (
    <div className="page page--mixer">
      <h1 className="page-title">Mixer</h1>

      {/* Três partes; as três ficam montadas, trocar não para decks nem sirenes. */}
      <div className="segmented mixer-parts" role="tablist" aria-label="Parte do mixer">
        {(
          [
            ['deck', 'Deck'],
            ['sirenes', 'Sirenes'],
            ['biblioteca', 'Biblioteca'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={part === key}
            className={part === key ? 'is-active' : ''}
            onClick={() => setPart(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <section aria-label="Decks" className="mixer-part" hidden={part !== 'deck'}>
        <div className="decks">
          <Deck label="A" tune={deckA} crossGain={gainA} />
          <Deck label="B" tune={deckB} crossGain={gainB} />
        </div>

        <div className="mixer-controls">
          <label className="slider-row slider-row--cross">
            <span>A</span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.01}
              value={crossfader}
              onChange={(e) => setCrossfader(Number(e.target.value))}
              aria-label="Crossfader entre Deck A e Deck B"
            />
            <span>B</span>
          </label>
          <p className="mixer-controls-label">Crossfader</p>
          <label className="slider-row">
            Eco de dub
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.01}
              value={echo}
              onChange={(e) => {
                setEcho(Number(e.target.value));
                setEchoAmount(Number(e.target.value));
              }}
              aria-label="Intensidade do eco de dub"
            />
          </label>
        </div>
      </section>

      <section
        aria-label="Biblioteca de tunes"
        className="library mixer-part"
        hidden={part !== 'biblioteca'}
      >
        <h2 className="page-title">Biblioteca</h2>

        <LibraryPlayerCard
          listTunes={library}
          listLabel={
            libraryTab === 'playlists'
              ? (selectedPlaylist?.name ?? 'Playlists')
              : libraryTab === 'mine'
                ? 'Minhas'
                : libraryTab === 'saved'
                  ? 'Salvas'
                  : 'Para você'
          }
        />

        <div className="segmented library-tabs" role="tablist" aria-label="Fonte da biblioteca">
          {(
            [
              ['mine', 'Minhas'],
              ['saved', 'Salvas'],
              ['foryou', 'Para você'],
              ['playlists', 'Playlists'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={libraryTab === key}
              className={libraryTab === key ? 'is-active' : ''}
              onClick={() => setLibraryTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {libraryTab === 'mine' && (
          <div className="library-import">
        <UploadArea
          accept="audio/*"
          kind="audio"
          hint="Importar tune do celular"
          file={pendingTune?.file ?? null}
          onRemove={() => setPendingTune(null)}
          onFile={(file) => setPendingTune({ file, title: fileBaseName(file) })}
        />
        {pendingTune && (
          <form
            className="form mixer-import-form"
            onSubmit={(e) => {
              e.preventDefault();
              void addImportedTune();
            }}
          >
            <label>
              Título da tune
              <input
                value={pendingTune.title}
                onChange={(e) => setPendingTune({ ...pendingTune, title: e.target.value })}
                required
                autoFocus
              />
            </label>
            <div className="mixer-import-actions">
              <button type="submit" className="btn btn--primary" disabled={importingTune}>
                {importingTune ? 'Importando…' : 'Adicionar à biblioteca'}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setPendingTune(null)}
                disabled={importingTune}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
          </div>
        )}

        {libraryTab === 'playlists' && !selectedPlaylist && (
          <div className="playlist-list">
            {visiblePlaylists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                className="list-row"
                onClick={() => {
                  setSelectedPlaylistId(playlist.id);
                  setConfirmDeletePlaylist(false);
                }}
              >
                <PlaylistCover playlist={playlist} size={52} />
                <span className="list-row-main">
                  <strong>{playlist.name}</strong>
                  <small>
                    {playlist.ownerUid === me?.uid
                      ? 'Sua playlist'
                      : `de ${users[playlist.ownerUid]?.name ?? 'alguém'} • salva`}{' '}
                    • {playlist.tunes.length}{' '}
                    {playlist.tunes.length === 1 ? 'tune' : 'tunes'}
                  </small>
                </span>
              </button>
            ))}
            {visiblePlaylists.length === 0 && (
              <p className="muted empty-note">
                Nenhuma playlist ainda. Toca nos “...” de uma tune e cria a primeira.
              </p>
            )}
          </div>
        )}

        {libraryTab === 'playlists' && selectedPlaylist && (
          <div className="playlist-detail">
            <button
              type="button"
              className="back-btn"
              onClick={() => setSelectedPlaylistId(null)}
            >
              <ChevronLeftIcon size={20} /> Playlists
            </button>
            <div className="playlist-detail-head">
              <PlaylistCover playlist={selectedPlaylist} size={96} />
              <div className="playlist-detail-info">
                <h3>{selectedPlaylist.name}</h3>
                <p className="muted">
                  {selectedPlaylist.ownerUid === me?.uid
                    ? 'Sua playlist'
                    : `de ${users[selectedPlaylist.ownerUid]?.name ?? 'alguém'}`}{' '}
                  • {selectedPlaylist.tunes.length}{' '}
                  {selectedPlaylist.tunes.length === 1 ? 'tune' : 'tunes'}
                </p>
                <div className="playlist-detail-actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--small"
                    disabled={selectedPlaylist.tunes.length === 0}
                    onClick={() =>
                      libraryPlayer.playQueue(selectedPlaylist.tunes, 0, selectedPlaylist.name)
                    }
                  >
                    <PlayIcon size={15} /> Tocar
                  </button>
                  <button
                    type="button"
                    className="btn btn--light btn--small"
                    onClick={() =>
                      setSendTarget({ kind: 'playlist', id: selectedPlaylist.id })
                    }
                  >
                    <SendIcon size={15} /> Compartilhar
                  </button>
                  {selectedPlaylist.ownerUid !== me?.uid && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--small"
                      onClick={() => toggleSavePlaylist(selectedPlaylist.id)}
                      aria-pressed={savedPlaylistIds.has(selectedPlaylist.id)}
                    >
                      <BookmarkIcon size={15} />{' '}
                      {savedPlaylistIds.has(selectedPlaylist.id) ? 'Salva' : 'Salvar'}
                    </button>
                  )}
                  {selectedPlaylist.ownerUid === me?.uid && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--small playlist-delete-btn"
                      onClick={() => {
                        if (confirmDeletePlaylist) {
                          deletePlaylist(selectedPlaylist.id);
                          setSelectedPlaylistId(null);
                          setConfirmDeletePlaylist(false);
                        } else {
                          setConfirmDeletePlaylist(true);
                          window.setTimeout(() => setConfirmDeletePlaylist(false), 3000);
                        }
                      }}
                    >
                      <TrashIcon size={15} />{' '}
                      {confirmDeletePlaylist ? 'Excluir mesmo?' : 'Excluir'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {libraryTab !== 'playlists' && (
        <label className="search-field">
          <SearchIcon size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar tune…"
            aria-label="Buscar tune na biblioteca"
          />
        </label>
        )}
        {(libraryTab !== 'playlists' || selectedPlaylist) &&
          library.map((tune, tuneIndex) => {
          const isCurrent = libraryPlayer.current?.id === tune.id;
          return (
          <div
            key={tune.id}
            className={`list-row list-row--static library-row${isCurrent ? ' is-playing' : ''}`}
          >
            <button
              type="button"
              className="library-row-main"
              aria-label={
                isCurrent && libraryPlayer.playing
                  ? `Pausar ${tune.title}`
                  : `Tocar ${tune.title}`
              }
              onClick={() => {
                if (isCurrent) libraryPlayer.togglePlay();
                else
                  libraryPlayer.playQueue(
                    library,
                    tuneIndex,
                    libraryTab === 'playlists'
                      ? (selectedPlaylist?.name ?? 'Playlists')
                      : libraryTab === 'mine'
                        ? 'Minhas'
                        : libraryTab === 'saved'
                          ? 'Salvas'
                          : 'Para você',
                  );
              }}
            >
              {tune.coverUrl ? (
                <img loading="lazy" decoding="async" className="venue-thumb tune-thumb-img" src={tune.coverUrl} alt="" />
              ) : (
                <span
                  className="venue-thumb"
                  style={{ background: `hsl(${tune.coverHue} 65% 40%)` }}
                  aria-hidden="true"
                >
                  🎵
                </span>
              )}
              <span className="list-row-main">
                <strong>{tune.title}</strong>
                <small>
                  {isCurrent ? (libraryPlayer.playing ? 'Tocando agora • ' : 'Pausada • ') : ''}
                  {tune.artist} • {formatTime(tune.durationSec)}
                </small>
              </span>
            </button>
            <div className="library-row-actions">
            <button
              type="button"
              className="btn btn--small btn--ghost"
              onClick={() => loadOnDeck('A', tune)}
            >
              Carregar no A
            </button>
            <button
              type="button"
              className="btn btn--small btn--ghost"
              onClick={() => loadOnDeck('B', tune)}
            >
              Carregar no B
            </button>
            <button
              type="button"
              className="icon-btn tune-menu-btn"
              onClick={() => setPlaylistTune(tune)}
              aria-label={`Opções da tune ${tune.title}: adicionar à playlist`}
            >
              <DotsIcon size={20} />
            </button>
            {selectedPlaylist && selectedPlaylist.ownerUid === me?.uid && (
              <button
                type="button"
                className="icon-btn tune-remove-btn"
                onClick={() => removeTuneFromPlaylist(selectedPlaylist.id, tune.id)}
                aria-label={`Remover ${tune.title} da playlist`}
              >
                ×
              </button>
            )}
            </div>
          </div>
          );
          })}

        {library.length === 0 && libraryTab !== 'playlists' && (
          <p className="muted">
            {libraryTab === 'mine'
              ? 'Nenhuma tune importada ainda. Importa uma do celular aqui em cima.'
              : 'Nenhuma tune aqui ainda.'}
          </p>
        )}
        {libraryTab === 'playlists' && selectedPlaylist && library.length === 0 && (
          <p className="muted">Playlist vazia. Adiciona tunes pelos “...” de cada tune.</p>
        )}
      </section>

      <SirensView hidden={part !== 'sirenes'} />
    </div>
  );
}
