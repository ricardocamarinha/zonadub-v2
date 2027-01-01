import { memo } from 'react';
import { useLibraryPlayer } from '../app/libraryPlayer';
import { useApp } from '../app/store';
import type { Playlist } from '../types';
import { lightImageUrl } from '../lib/media';
import { BookmarkIcon, DiscIcon, PauseIcon, PlayIcon } from './icons';

/**
 * Capa da playlist: foto enviada ou, sem capa, mosaico estilo Spotify —
 * quadrado 2x2 com as capas das 4 primeiras tunes (sem capa = vinil da cor
 * da tune; menos de 4 tunes completa com vinil padrão).
 */
export function PlaylistCover({
  playlist,
  size = 56,
}: {
  playlist: Playlist;
  size?: number;
}) {
  if (playlist.coverUrl) {
    return (
      <img loading="lazy" decoding="async"
        className="playlist-cover"
        src={lightImageUrl(playlist.coverUrl, 300)}
        alt=""
        style={{ width: size, height: size }}
      />
    );
  }
  const cells = [0, 1, 2, 3].map((i) => playlist.tunes[i]);
  return (
    <span
      className="playlist-cover playlist-cover--mosaic"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {cells.map((tune, i) =>
        tune?.coverUrl ? (
          <img loading="lazy" decoding="async" key={i} src={lightImageUrl(tune.coverUrl, 200)} alt="" />
        ) : (
          <span
            key={i}
            className="playlist-mosaic-cell"
            style={{
              background: tune
                ? `conic-gradient(from 20deg, hsl(${tune.coverHue} 70% 45%), #111 45%, hsl(${tune.coverHue} 70% 32%) 75%, #111)`
                : 'conic-gradient(from 20deg, #2b2b2b, #111 45%, #262626 75%, #111)',
            }}
          >
            <DiscIcon size={Math.max(12, size / 4)} />
          </span>
        ),
      )}
    </span>
  );
}

/** Card de playlist no feed/coletivo/conversa: capa, nome, dono, tunes e tocar/salvar. */
export const PlaylistCard = memo(function PlaylistCard({
  playlist,
  compact = false,
}: {
  playlist: Playlist;
  compact?: boolean;
}) {
  const { users, me, savedPlaylistIds, toggleSavePlaylist } = useApp();
  const player = useLibraryPlayer();
  const owner = users[playlist.ownerUid];
  const isMine = me?.uid === playlist.ownerUid;
  const saved = savedPlaylistIds.has(playlist.id);
  const isCurrentQueue =
    player.queueLabel === playlist.name &&
    player.queue.length === playlist.tunes.length &&
    playlist.tunes.length > 0 &&
    player.current != null &&
    playlist.tunes.some((t) => t.id === player.current?.id);

  return (
    <div className={`playlist-card${compact ? ' playlist-card--compact' : ''}`}>
      <PlaylistCover playlist={playlist} size={compact ? 56 : 72} />
      <div className="playlist-card-main">
        <small className="playlist-card-kind">Playlist</small>
        <strong>{playlist.name}</strong>
        <span>
          {owner ? `de ${owner.name}` : 'da cena'} • {playlist.tunes.length}{' '}
          {playlist.tunes.length === 1 ? 'tune' : 'tunes'}
        </span>
        <div className="playlist-card-actions">
          <button
            type="button"
            className="btn btn--primary btn--small"
            disabled={playlist.tunes.length === 0}
            onClick={() => {
              if (isCurrentQueue) player.togglePlay();
              else player.playQueue(playlist.tunes, 0, playlist.name);
            }}
            aria-label={
              isCurrentQueue && player.playing
                ? `Pausar playlist ${playlist.name}`
                : `Ouvir playlist ${playlist.name}`
            }
          >
            {isCurrentQueue && player.playing ? (
              <PauseIcon size={15} />
            ) : (
              <PlayIcon size={15} />
            )}
            {isCurrentQueue && player.playing ? 'Pausar' : 'Ouvir'}
          </button>
          {!isMine && (
            <button
              type="button"
              className={`btn btn--small ${saved ? 'btn--ghost' : 'btn--light'}`}
              onClick={() => toggleSavePlaylist(playlist.id)}
              aria-pressed={saved}
            >
              <BookmarkIcon size={15} /> {saved ? 'Salva' : 'Salvar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
