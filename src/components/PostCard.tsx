import { memo, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../app/store';
import { SynthTunePlayer, claimAudioFocus, registerAudioFocus } from '../lib/audio';
import { formatCount, formatTime } from '../lib/format';
import { lightAudioUrl, lightImageUrl, lightVideoUrl } from '../lib/media';
import type { Post, Tune } from '../types';
import { Avatar, ColetivoAvatar } from './Avatar';
import { Sheet } from './Sheet';
import { coletivoRoleLabel } from '../lib/coletivoRoles';
import { uploadMedia, uploadLimitError } from '../lib/upload';
import { SharedFlyerCard } from './FlyerCard';
import { PlaylistCard } from './PlaylistUI';
import { VertenteChip, VertentePicker } from './Vertente';
import { asVertente, type Vertente } from '../lib/vertentes';
import {
  BookmarkIcon,
  CommentIcon,
  DiscIcon,
  DotsIcon,
  EyeIcon,
  HeartIcon,
  PauseIcon,
  PlayIcon,
  RepostIcon,
  SendIcon,
} from './icons';

export function TuneMiniPlayer({ tune }: { tune: Tune }) {
  const playerRef = useRef<SynthTunePlayer | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const focusId = useId();

  // Player da biblioteca/decks tocando pausa a tune do feed, e vice-versa.
  useEffect(
    () =>
      registerAudioFocus(focusId, 'feed', () => {
        playerRef.current?.pause();
        audioRef.current?.pause();
        setPlaying(false);
      }),
    [focusId],
  );

  // Tick de progresso só tocando; desmontar para o áudio de qualquer jeito.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (audioRef.current) setPosition(audioRef.current.currentTime);
      else if (playerRef.current) setPosition(playerRef.current.positionSec);
    }, 250);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(
    () => () => {
      playerRef.current?.stop();
      audioRef.current?.pause();
    },
    [],
  );

  const toggle = () => {
    if (tune.audioUrl) {
      if (!audioRef.current) {
        // Entrega leve (MP3 128k); se a transformação falhar, cai pra original.
        const audio = new Audio();
        audio.preload = 'none';
        audio.src = lightAudioUrl(tune.audioUrl) ?? tune.audioUrl;
        audio.onerror = () => {
          if (tune.audioUrl && audio.src !== tune.audioUrl) {
            audio.src = tune.audioUrl;
            void audio.play().catch(() => setPlaying(false));
          }
        };
        audio.onended = () => setPlaying(false);
        audioRef.current = audio;
      }
      if (playing) audioRef.current.pause();
      else {
        claimAudioFocus('feed');
        void audioRef.current.play();
      }
      setPlaying(!playing);
      return;
    }
    if (!playerRef.current) playerRef.current = new SynthTunePlayer(tune.seed, tune.durationSec);
    if (playing) playerRef.current.pause();
    else {
      claimAudioFocus('feed');
      playerRef.current.play();
    }
    setPlaying(!playing);
  };

  const seek = (sec: number) => {
    const target = Math.max(0, Math.min(tune.durationSec, sec));
    setPosition(target);
    if (tune.audioUrl) {
      if (!audioRef.current) {
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.src = lightAudioUrl(tune.audioUrl) ?? tune.audioUrl;
        audio.onended = () => setPlaying(false);
        audioRef.current = audio;
      }
      // Antes dos metadados o navegador guarda o ponto e aplica ao carregar.
      try {
        audioRef.current.currentTime = target;
      } catch {
        /* metadados ainda não chegaram */
      }
    } else {
      if (!playerRef.current) playerRef.current = new SynthTunePlayer(tune.seed, tune.durationSec);
      playerRef.current.seek(target);
    }
  };
  return (
    <div className="tune-player">
      <div
        className={`tune-cover${playing ? ' is-spinning' : ''}`}
        style={
          tune.coverUrl
            ? {
                backgroundImage: `url(${lightImageUrl(tune.coverUrl, 400)})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                background: `conic-gradient(from 20deg, hsl(${tune.coverHue} 70% 45%), #111 40%, hsl(${tune.coverHue} 70% 35%) 70%, #111)`,
              }
        }
        aria-hidden="true"
      >
        <DiscIcon size={30} />
      </div>
      <div className="tune-info">
        <span className="tune-title-row">
          <VertenteChip vertente={tune.vertente} />
          <strong>{tune.title}</strong>
        </span>
        <input
          type="range"
          className="tune-seek"
          min={0}
          max={tune.durationSec || 1}
          step={0.1}
          value={Math.min(position, tune.durationSec || 1)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={`Posição de ${tune.title}`}
          style={
            {
              '--seek-pct': `${Math.min(100, (position / (tune.durationSec || 1)) * 100)}%`,
            } as CSSProperties
          }
        />
        <span className="tune-time">
          {formatTime(position)} / {formatTime(tune.durationSec)}
        </span>
      </div>
      <div className="tune-player-actions">
        <button
          type="button"
          className="round-btn round-btn--accent tune-play-btn play-btn"
          onClick={toggle}
          aria-label={playing ? `Pausar ${tune.title}` : `Tocar ${tune.title}`}
        >
          {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
        </button>
      </div>
    </div>
  );
}

export const PostCard = memo(function PostCard({
  post,
  showColetivoRole = false,
}: {
  post: Post;
  // Cargo/função só dentro da página do coletivo; no feed/perfil não aparece.
  showColetivoRole?: boolean;
}) {
  const {
    users,
    coletivos,
    me,
    toggleLike,
    toggleRepost,
    toggleSave,
    addComment,
    setSendTarget,
    openProfile,
    openColetivo,
    setTab,
    focusPostId,
    clearFocusPost,
    following,
    followRequested,
    justFollowed,
    justFollowRequested,
    toggleFollow,
    registerVideoView,
    toggleHideLikes,
    toggleHideViews,
    deletePost,
    editPost,
    showToast,
    setPlaylistTune,
    setPublishing,
    onlineUids,
  } = useApp();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editVertente, setEditVertente] = useState<Vertente | null>(null);
  const [editCover, setEditCover] = useState<{ file: File; url: string } | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const editCoverInputRef = useRef<HTMLInputElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [commentText, setCommentText] = useState('');
  const articleRef = useRef<HTMLElement | null>(null);
  const focused = focusPostId === post.id;

  // Vindo da pesquisa geral: rola até o post e destaca por alguns segundos.
  useEffect(() => {
    if (!focused) return;
    const scrollTimer = window.setTimeout(() => {
      articleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 450);
    const clearTimer = window.setTimeout(clearFocusPost, 4000);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focused, clearFocusPost]);

  const author = users[post.authorUid];
  const coletivo = post.coletivoId ? coletivos.find((c) => c.id === post.coletivoId) : undefined;
  const pinnedColetivo = author?.pinnedColetivoId
    ? coletivos.find((c) => c.id === author.pinnedColetivoId)
    : undefined;
  if (!author) return null;

  const isFollowingAuthor = following.has(author.uid);
  const requestedAuthor = followRequested.has(author.uid);
  // "Seguindo"/"Solicitado" no post é só a confirmação de quem acabou de
  // seguir/solicitar nesta sessão. Quem já era seguido (ou já tinha solicitação)
  // antes de abrir/atualizar a página aparece só com foto e nome.
  const showFollowButton =
    !!me &&
    author.uid !== me.uid &&
    !isFollowingAuthor &&
    (!requestedAuthor || justFollowRequested.has(author.uid));
  const showFollowingButton =
    !!me && author.uid !== me.uid && isFollowingAuthor && justFollowed.has(author.uid);

  return (
    <article
      ref={articleRef}
      id={`post-${post.id}`}
      className={`post${focused ? ' is-highlighted' : ''}`}
    >
      {post.repostedByMe && <p className="post-repost-label">Você repostou</p>}
      {post.sentToColetivo && <p className="post-repost-label">Você enviou pra esse coletivo</p>}
      <header className="post-header">
        <Avatar
          name={author.name}
          hue={author.bannerHue}
          photoUrl={author.photoUrl}
          size={40}
          online={onlineUids.has(author.uid)}
          onClick={() => openProfile(author.uid)}
          label={`Abrir perfil de ${author.name}`}
        />
        <div className="post-author">
          <span className="post-author-name">
            <button type="button" className="link-btn" onClick={() => openProfile(author.uid)}>
              {author.name}
            </button>
            {pinnedColetivo && (
              <ColetivoAvatar
                name={pinnedColetivo.name}
                hue={pinnedColetivo.hue}
                photoUrl={pinnedColetivo.photoUrl || undefined}
                size={24}
                onClick={() => openColetivo(pinnedColetivo.id)}
              />
            )}
            {coletivo && coletivo.id !== pinnedColetivo?.id && (
              <ColetivoAvatar
                name={coletivo.name}
                hue={coletivo.hue}
                photoUrl={coletivo.photoUrl}
                size={22}
                onClick={() => openColetivo(coletivo.id)}
              />
            )}
          </span>
          {showColetivoRole && coletivo && (
            <small className="post-author-role">
              {coletivoRoleLabel(coletivo, author.uid) ?? 'membro'}
            </small>
          )}
        </div>
        {showFollowButton && (
          <button
            type="button"
            className={`btn btn--small post-follow-btn${
              requestedAuthor ? ' btn--ghost' : ' btn--primary'
            }`}
            onClick={() => toggleFollow(author.uid)}
            aria-label={
              requestedAuthor
                ? `Cancelar solicitação para seguir ${author.name}`
                : `Seguir ${author.name}`
            }
          >
            {requestedAuthor ? 'Solicitado' : 'Seguir'}
          </button>
        )}
        {showFollowingButton && (
          <button
            type="button"
            className="btn btn--small btn--ghost post-follow-btn"
            onClick={() => {
              if (confirmUnfollow) {
                toggleFollow(author.uid);
                setConfirmUnfollow(false);
              } else {
                setConfirmUnfollow(true);
                window.setTimeout(() => setConfirmUnfollow(false), 3000);
              }
            }}
            aria-label={
              confirmUnfollow
                ? `Confirmar deixar de seguir ${author.name}`
                : `Você segue ${author.name}. Tocar para deixar de seguir`
            }
          >
            {confirmUnfollow ? 'Deixar de seguir?' : 'Seguindo'}
          </button>
        )}
        {me && (author.uid === me.uid || (post.kind === 'tune' && post.tune)) && (
          <span className="post-options-wrap">
            <button
              type="button"
              className="icon-btn post-options-btn"
              onClick={() => setOptionsOpen((v) => !v)}
              aria-label={author.uid === me.uid ? 'Opções do seu post' : 'Opções do post'}
              aria-expanded={optionsOpen}
            >
              <DotsIcon size={20} />
            </button>
            {optionsOpen && (
              <span className="post-options-menu" role="menu">
                {post.kind === 'tune' && post.tune && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsOpen(false);
                      setPlaylistTune(post.tune!);
                    }}
                  >
                    Adicionar à playlist
                  </button>
                )}
                {author.uid === me.uid && (
                  <>
                    <span className="post-options-counts">
                      {formatCount(post.likeCount)} curtidas
                      {post.kind === 'video' &&
                        ` • ${formatCount(post.viewCount ?? 0)} visualizações`}
                    </span>
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={!!post.hideLikes}
                      onClick={() => toggleHideLikes(post.id)}
                    >
                      Ocultar curtidas
                      <span
                        className={`switch${post.hideLikes ? ' is-on' : ''}`}
                        aria-hidden="true"
                      >
                        <span />
                      </span>
                    </button>
                    {post.kind === 'video' && (
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={!!post.hideViews}
                        onClick={() => toggleHideViews(post.id)}
                      >
                        Ocultar visualizações
                        <span
                          className={`switch${post.hideViews ? ' is-on' : ''}`}
                          aria-hidden="true"
                        >
                          <span />
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOptionsOpen(false);
                        setEditText(post.text);
                        setEditTitle(post.tune?.title ?? '');
                        setEditVertente(asVertente(post.tune?.vertente) ?? null);
                        setEditCover(null);
                        setEditOpen(true);
                      }}
                    >
                      Editar publicação
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="post-options-delete"
                      onClick={() => {
                        if (confirmDelete) {
                          setOptionsOpen(false);
                          deletePost(post.id);
                        } else {
                          setConfirmDelete(true);
                          window.setTimeout(() => setConfirmDelete(false), 3000);
                        }
                      }}
                    >
                      {confirmDelete ? 'Excluir mesmo? Toque de novo' : 'Excluir publicação'}
                    </button>
                  </>
                )}
              </span>
            )}
          </span>
        )}
      </header>

      {/* Legenda acima do conteúdo, logo abaixo de foto/nome. */}
      {post.text && <p className="post-text">{post.text}</p>}

      {post.kind === 'photo' &&
        (post.mediaUrl ? (
          <img
            loading="lazy"
            decoding="async"
            className="post-media-img"
            src={lightImageUrl(post.mediaUrl, 1080)}
            alt={post.mediaLabel ?? 'Foto do post'}
          />
        ) : (
          <div
            className="post-media"
            style={{
              background: `linear-gradient(150deg, hsl(${post.mediaHue ?? 140} 55% 32%), hsl(${((post.mediaHue ?? 140) + 70) % 360} 60% 18%))`,
            }}
            role="img"
            aria-label={post.mediaLabel ?? 'Foto do post'}
          >
            <span className="post-media-label">{post.mediaLabel}</span>
          </div>
        ))}
      {post.kind === 'video' &&
        (post.mediaUrl ? (
          <video
            className="post-media-img"
            src={lightVideoUrl(post.mediaUrl)}
            controls
            playsInline
            preload="metadata"
            onPlay={() => registerVideoView(post.id)}
          />
        ) : (
          <button
            type="button"
            className="post-media post-media--video post-media--video-btn"
            aria-label={
              videoPlaying
                ? `Pausar vídeo: ${post.mediaLabel ?? 'Vídeo do post'}`
                : `Assistir vídeo: ${post.mediaLabel ?? 'Vídeo do post'}`
            }
            aria-pressed={videoPlaying}
            onClick={() => {
              if (!videoPlaying) registerVideoView(post.id);
              setVideoPlaying((v) => !v);
            }}
          >
            {videoPlaying ? <PauseIcon size={44} /> : <PlayIcon size={44} />}
            <span className="post-media-label">{post.mediaLabel}</span>
          </button>
        ))}
      {post.kind === 'tune' && post.tune && (
        <div className="post-tune-wrap">
          <TuneMiniPlayer tune={post.tune} />
        </div>
      )}

      {post.kind === 'playlist' && post.playlist && (
        <div className="post-playlist-wrap">
          <PlaylistCard playlist={post.playlist} />
        </div>
      )}

      {post.kind === 'flyer' && post.flyer && (
        <div className="post-flyer-wrap">
          <SharedFlyerCard flyer={post.flyer} />
        </div>
      )}

      <div className="post-actions">
        <button
          type="button"
          className={`action-btn${post.likedByMe ? ' is-liked' : ''}`}
          onClick={() => toggleLike(post.id)}
          aria-label="Curtir"
          aria-pressed={post.likedByMe}
        >
          <HeartIcon size={17} /> {!post.hideLikes && formatCount(post.likeCount)}
        </button>
        <button
          type="button"
          className="action-btn"
          onClick={() => setCommentsOpen((v) => !v)}
          aria-label="Comentários"
          aria-expanded={commentsOpen}
        >
          <CommentIcon size={17} /> {post.comments.length}
        </button>
        <button
          type="button"
          className={`action-btn${post.repostedByMe ? ' is-reposted' : ''}`}
          onClick={() => toggleRepost(post.id)}
          aria-label="Repostar"
          aria-pressed={post.repostedByMe}
        >
          <RepostIcon size={17} /> {formatCount(post.repostCount)}
        </button>
        {post.kind === 'video' && !post.hideViews && (
          <span className="action-views" aria-label={`${post.viewCount ?? 0} visualizações`}>
            <EyeIcon size={16} /> {formatCount(post.viewCount ?? 0)}
          </span>
        )}
        <button
          type="button"
          className="action-btn"
          onClick={() => setSendTarget({ kind: 'post', id: post.id })}
          aria-label="Enviar para pessoa ou coletivo"
        >
          <SendIcon size={16} />
        </button>
        <button
          type="button"
          className={`action-btn action-btn--save${post.savedByMe ? ' is-saved' : ''}`}
          onClick={() => toggleSave(post.id)}
          aria-label={
            post.playlist
              ? 'Salvar playlist na Biblioteca'
              : post.tune
                ? 'Salvar tune para mixar'
                : 'Salvar post'
          }
          aria-pressed={post.savedByMe}
        >
          <BookmarkIcon size={16} />
        </button>
      </div>

      {editOpen && me && (
        <Sheet title="Editar publicação" onClose={() => !editSaving && setEditOpen(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (editSaving) return;
              if (post.kind === 'text' && !editText.trim()) {
                showToast('A legenda não pode ficar vazia.');
                return;
              }
              setEditSaving(true);
              try {
                if (editCover) setPublishing({ label: 'Enviando capa', percent: 0 });
                const tuneCoverUrl = editCover
                  ? await uploadMedia(me.uid, 'photos', editCover.file, true, (percent) =>
                      setPublishing({ label: 'Enviando capa', percent }),
                    )
                  : undefined;
                editPost(post.id, {
                  text: editText.trim(),
                  tuneCoverUrl,
                  tuneTitle: post.tune ? editTitle.trim() || post.tune.title : undefined,
                  tuneVertente: post.tune ? editVertente : undefined,
                });
                if (editCover) URL.revokeObjectURL(editCover.url);
                setEditCover(null);
                setEditOpen(false);
                showToast('Publicação atualizada!');
              } catch (error) {
                showToast(error instanceof Error ? error.message : 'Não consegui salvar a edição.');
              } finally {
                setPublishing(null);
                setEditSaving(false);
              }
            }}
          >
            {post.kind === 'tune' && post.tune && (
              <div className="edit-post-cover">
                <button
                  type="button"
                  className="tune-preview-cover has-cover"
                  onClick={() => editCoverInputRef.current?.click()}
                  aria-label="Trocar capa da tune"
                >
                  {editCover || post.tune.coverUrl ? (
                    <img
                      src={editCover?.url ?? lightImageUrl(post.tune.coverUrl, 400)}
                      alt=""
                      className="edit-post-cover-img"
                    />
                  ) : (
                    <DiscIcon size={30} />
                  )}
                </button>
                <span>
                  <strong>{post.tune.title}</strong>
                  <small>Toque na capa para trocar a foto</small>
                </span>
                <input
                  ref={editCoverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const limitError = uploadLimitError(file);
                    if (limitError) {
                      showToast(limitError);
                      return;
                    }
                    setEditCover((prev) => {
                      if (prev) URL.revokeObjectURL(prev.url);
                      return { file, url: URL.createObjectURL(file) };
                    });
                  }}
                />
              </div>
            )}
            {post.kind === 'tune' && post.tune && (
              <>
                <label>
                  Nome da tune
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                </label>
                <VertentePicker value={editVertente} onChange={setEditVertente} />
              </>
            )}
            <label>
              Legenda
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                rows={4}
                placeholder="Escreve a legenda…"
              />
            </label>
            <button type="submit" className="btn btn--primary btn--block" disabled={editSaving}>
              {editSaving ? 'Salvando…' : 'Salvar'}
            </button>
          </form>
        </Sheet>
      )}

      {commentsOpen && (
        <div className="post-comments">
          {post.comments.map((comment) => (
            <p key={comment.id}>
              <strong>@{users[comment.authorUid]?.username}</strong> {comment.text}
            </p>
          ))}
          {me ? (
            <form
              className="comment-form"
              onSubmit={(e) => {
                e.preventDefault();
                addComment(post.id, commentText);
                setCommentText('');
              }}
            >
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Comentar…"
                aria-label="Escrever comentário"
              />
              <button type="submit" className="btn btn--small btn--primary">
                Enviar
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn--small btn--primary"
              onClick={() => setTab('profile')}
            >
              Entrar para comentar
            </button>
          )}
        </div>
      )}
    </article>
  );
});
