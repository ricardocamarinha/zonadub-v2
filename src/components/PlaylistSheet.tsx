import { useState } from 'react';
import { useApp } from '../app/store';
import { PlaylistCover } from './PlaylistUI';
import { Sheet } from './Sheet';
import { UploadArea } from './UploadArea';

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo'));
    reader.readAsDataURL(file);
  });
}

/** Folha do "..." da tune: playlists da pessoa + criar nova já adicionando. */
export function AddToPlaylistSheet() {
  const { playlistTune, setPlaylistTune, playlists, me, addTuneToPlaylist, createPlaylist } =
    useApp();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  if (!playlistTune) return null;

  const mine = playlists.filter((pl) => pl.ownerUid === me?.uid);
  const close = () => {
    setPlaylistTune(null);
    setCreating(false);
    setName('');
    setCoverFile(null);
  };

  const submitCreate = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const coverUrl = coverFile ? await readAsDataUrl(coverFile) : undefined;
      createPlaylist(name, coverUrl, playlistTune);
      close();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Adicionar à playlist" onClose={close}>
      <p className="muted playlist-sheet-tune">
        “{playlistTune.title}” — {playlistTune.artist}
      </p>

      {mine.map((playlist) => {
        const already = playlist.tunes.some((t) => t.id === playlistTune.id);
        return (
          <button
            key={playlist.id}
            type="button"
            className="list-row"
            onClick={() => {
              addTuneToPlaylist(playlist.id, playlistTune);
              if (!already) close();
            }}
          >
            <PlaylistCover playlist={playlist} size={48} />
            <span className="list-row-main">
              <strong>{playlist.name}</strong>
              <small>
                {playlist.tunes.length} {playlist.tunes.length === 1 ? 'tune' : 'tunes'}
                {already ? ' • já está aqui' : ''}
              </small>
            </span>
            <span className="playlist-add-mark" aria-hidden="true">
              {already ? '✓' : '+'}
            </span>
          </button>
        );
      })}
      {mine.length === 0 && !creating && (
        <p className="muted empty-note">Você ainda não tem playlist. Cria a primeira aqui embaixo.</p>
      )}

      {!creating ? (
        <button
          type="button"
          className="btn btn--primary btn--block playlist-new-btn"
          onClick={() => setCreating(true)}
        >
          + Nova playlist
        </button>
      ) : (
        <form
          className="form playlist-create-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submitCreate();
          }}
        >
          <label>
            Nome da playlist
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Steppers pra praça cheia"
              required
              autoFocus
            />
          </label>
          <UploadArea
            accept="image/*"
            kind="image"
            hint="Capa da playlist (opcional)"
            file={coverFile}
            onRemove={() => setCoverFile(null)}
            onFile={setCoverFile}
          />
          <p className="muted form-note">
            Sem capa, a playlist usa o mosaico com as capas das 4 primeiras tunes.
          </p>
          <div className="mixer-import-actions">
            <button type="submit" className="btn btn--primary" disabled={saving || !name.trim()}>
              {saving ? 'Criando…' : 'Criar e adicionar'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setCreating(false)}
              disabled={saving}
            >
              Voltar
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
