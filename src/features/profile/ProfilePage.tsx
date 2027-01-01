import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { Avatar, ColetivoAvatar } from '../../components/Avatar';
import {
  BanIcon,
  BookmarkIcon,
  GridIcon,
  RepostIcon,
  CameraIcon,
  ChartIcon,
  CheckIcon,
  ChevronLeftIcon,
  DotsIcon,
  EyeOffIcon,
  GearIcon,
  GoogleIcon,
  LockIcon,
  LogoutIcon,
  MoonIcon,
  PauseIcon,
  PlayIcon,
  ShieldIcon,
  StarIcon,
  StoreIcon,
  SunIcon,
  TrashIcon,
  XIcon,
} from '../../components/icons';
import { CreateBar } from '../../components/CreateBar';
import { PhotoCameraButton, PhotoEditorSheet } from '../../components/PhotoEditor';
import { PostCard } from '../../components/PostCard';
import { UploadArea, type UploadedFileInfo } from '../../components/UploadArea';
import { VinylDisc } from '../../components/VinylDisc';
import { SynthTunePlayer, claimAudioFocus, registerAudioFocus } from '../../lib/audio';
import { isFirebaseConfigured } from '../../services/firebase/env';
import { formatCount } from '../../lib/format';
import { readAsDataUrl, uploadMedia, uploadOrDataUrl } from '../../lib/upload';
import type { UserProfile } from '../../types';
import '../../styles/area-profile.css';

type ProfileView = 'main' | 'edit' | 'privacy' | 'stats' | 'followers' | 'following' | 'settings';

// Leaflet só baixa quando o mini mapa de favoritos aparece no perfil.
const FavoriteVenuesMap = lazy(() => import('../../components/FavoriteVenuesMap'));

function LoggedOut() {
  const { users, enterWithProfile, showToast } = useApp();
  const [registering, setRegistering] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);

  const taken = Object.values(users).some(
    (u) =>
      u.username && u.username.toLowerCase() === username.trim().toLowerCase().replace(/^@/, ''),
  );

  const startGoogle = async () => {
    if (!isFirebaseConfigured) {
      showToast('App indisponível no momento. Tenta de novo daqui a pouco.');
      return;
    }
    setBusy(true);
    try {
      const { signInWithGoogle } = await import('../../services/firebase/auth');
      const { getUserProfile } = await import('../../services/firebase/db');
      const account = await signInWithGoogle();
      const existing = await getUserProfile(account.uid);
      if (existing) {
        enterWithProfile(existing);
      } else {
        const draft: UserProfile = {
          uid: account.uid,
          name: account.name,
          username: '',
          email: account.email,
          photoUrl: account.photoUrl,
          bio: '',
          bannerHue: 140,
          accountType: 'normal',
          isPrivate: false,
          followers: 0,
          following: 0,
          postsCount: 0,
          credits: 0,
        };
        setRegistering(draft);
        setName(account.name);
      }
    } catch {
      showToast('Não deu para entrar com o Google. Tenta de novo.');
    } finally {
      setBusy(false);
    }
  };

  if (registering) {
    return (
      <div className="page auth-page">
        <img
          loading="lazy"
          decoding="async"
          src="/assets/logo-zonadub.webp"
          alt="ZonaDub"
          className="auth-logo"
        />
        <h1>Escolha seu @</h1>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const profile: UserProfile = {
              ...registering,
              name: name.trim(),
              username: username.trim().replace(/^@/, '').toLowerCase(),
            };
            if (busy) return;
            setBusy(true);
            try {
              const { registerProfile } = await import('../../services/firebase/db');
              await registerProfile(profile);
            } catch (error) {
              console.error('registerProfile', error);
              const { registerErrorMessage } = await import('../../lib/username');
              showToast(registerErrorMessage(error));
              return;
            } finally {
              setBusy(false);
            }
            enterWithProfile(profile);
          }}
        >
          <label>
            Nome (pode alterar)
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Seu @
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              pattern="@?[a-zA-Z0-9._]{3,30}"
              placeholder="@seu.nome"
            />
          </label>
          {taken && <p className="form-error">Esse @ já está em uso. Escolhe outro.</p>}
          <label className="radio-row">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              required
            />
            Aceito a política de privacidade e os termos do ZonaDub
          </label>
          <button
            type="submit"
            className="btn btn--primary btn--block"
            disabled={taken || !accepted || busy}
          >
            {busy ? 'Criando conta…' : 'Criar conta e entrar'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="page auth-page">
      <img
        loading="lazy"
        decoding="async"
        src="/assets/logo-zonadub.webp"
        alt="ZonaDub"
        className="auth-logo"
      />
      <button
        type="button"
        className="btn btn--google btn--block"
        onClick={startGoogle}
        disabled={busy}
      >
        <GoogleIcon size={20} />
        {busy ? 'Abrindo o Google…' : 'Continuar com Google'}
      </button>
    </div>
  );
}

function StatsView({ user, onBack }: { user: UserProfile; onBack: () => void }) {
  const { posts } = useApp();
  const [period, setPeriod] = useState<7 | 30>(7);
  const [real, setReal] = useState<{
    visits7: number;
    visits30: number;
    dailyVisits: number[];
    mapViews: number;
    directionsClicks: number;
    flyerViews: number;
  } | null>(null);
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let cancelled = false;
    void import('../../services/firebase/backend')
      .then((m) => m.fetchRealStats(user.uid))
      .then((r) => {
        if (!cancelled) setReal(r);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user.uid]);
  const mine = posts.filter((p) => p.authorUid === user.uid);
  const stats = {
    visits7: real?.visits7 ?? 0,
    visits30: real?.visits30 ?? 0,
    dailyVisits: real?.dailyVisits ?? [0, 0, 0, 0, 0, 0, 0],
    newFollowers: user.followers,
    likes: mine.reduce((sum, p) => sum + p.likeCount, 0),
    comments: mine.reduce((sum, p) => sum + p.comments.length, 0),
    postViews: mine.reduce((sum, p) => sum + (p.viewCount ?? 0), 0),
    mapViews: real?.mapViews ?? 0,
    directionsClicks: real?.directionsClicks ?? 0,
    flyerViews: real?.flyerViews ?? 0,
  };
  const visits = period === 7 ? stats.visits7 : stats.visits30;
  const max = Math.max(1, ...stats.dailyVisits);
  return (
    <div className="page">
      <button type="button" className="back-btn" onClick={onBack}>
        <ChevronLeftIcon size={20} /> Perfil
      </button>
      <h1 className="page-title">Estatísticas</h1>
      <div className="segmented" role="tablist" aria-label="Período das estatísticas">
        {([7, 30] as const).map((days) => (
          <button
            key={days}
            type="button"
            role="tab"
            aria-selected={period === days}
            className={period === days ? 'is-active' : ''}
            onClick={() => setPeriod(days)}
          >
            Últimos {days} dias
          </button>
        ))}
      </div>
      <section className="stats-hero">
        <span>Visitas ao perfil</span>
        <strong>{formatCount(visits)}</strong>
        <div className="stats-chart" aria-label="Visitas por dia">
          {stats.dailyVisits.map((value, i) => (
            <span
              key={i}
              style={{ height: `${Math.round((value / max) * 100)}%` }}
              title={`${value} visitas`}
            />
          ))}
        </div>
      </section>
      <div className="stats-grid">
        <div>
          <strong>{stats.newFollowers}</strong>
          <span>Novos seguidores</span>
        </div>
        <div>
          <strong>{formatCount(stats.likes)}</strong>
          <span>Curtidas</span>
        </div>
        <div>
          <strong>{stats.comments}</strong>
          <span>Comentários</span>
        </div>
        <div>
          <strong>{formatCount(stats.postViews)}</strong>
          <span>Visualizações de posts</span>
        </div>
        {user.accountType === 'commercial' && (
          <>
            <div>
              <strong>{formatCount(stats.mapViews ?? 0)}</strong>
              <span>Visualizações no mapa</span>
            </div>
            <div>
              <strong>{formatCount(stats.directionsClicks ?? 0)}</strong>
              <span>Toques em “Como chegar”</span>
            </div>
            <div>
              <strong>{formatCount(stats.flyerViews ?? 0)}</strong>
              <span>Visualizações de flyers</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * "Pessoas que talvez você conheça" (estilo Instagram): perfis que a pessoa
 * ainda não segue — fora ela mesma, bloqueados e quem já tem solicitação
 * pendente — com Seguir direto no card.
 */
function SuggestedPeople({ inPage = false }: { inPage?: boolean }) {
  const { me, users, following, followRequested, blocked, toggleFollow, openProfile, onlineUids } = useApp();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  if (!me) return null;
  const suggested = Object.values(users)
    .filter(
      (u) =>
        u.uid !== me.uid &&
        Boolean(u.username) &&
        !following.has(u.uid) &&
        !followRequested.has(u.uid) &&
        !blocked.has(u.uid) &&
        !dismissed.has(u.uid),
    )
    .sort((a, b) => b.followers - a.followers)
    .slice(0, 10);
  if (suggested.length === 0) return null;
  return (
    <section
      aria-label="Pessoas que talvez você conheça"
      className={`suggest-section${inPage ? ' suggest-section--in-page' : ''}`}
    >
      <h2 className="suggest-title">Pessoas que talvez você conheça</h2>
      <div className="suggest-carousel">
        {suggested.map((u) => (
          <div key={u.uid} className="suggest-card">
            <button
              type="button"
              className="suggest-dismiss"
              aria-label={`Dispensar sugestão de ${u.name}`}
              onClick={() => setDismissed((prev) => new Set(prev).add(u.uid))}
            >
              <XIcon size={14} />
            </button>
            <button
              type="button"
              className="suggest-card-main"
              onClick={() => openProfile(u.uid)}
              aria-label={`Ver perfil de ${u.name}`}
            >
              <Avatar
                name={u.name}
                hue={u.bannerHue}
                photoUrl={u.photoUrl || undefined}
                size={56}
                online={onlineUids.has(u.uid)}
              />
              <span className="suggest-card-name">{u.name}</span>
              <span className="suggest-card-sub">@{u.username}</span>
            </button>
            <div className="suggest-card-actions">
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => toggleFollow(u.uid)}
              >
                {u.isPrivate ? 'Solicitar' : 'Seguir'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ProfilePage({ viewingUid }: { viewingUid?: string }) {
  const {
    me,
    users,
    posts,
    coletivos,
    theme,
    toggleTheme,
    logout,
    updateMe,
    following,
    followRequested,
    toggleFollow,
    blocked,
    hiddenFrom,
    toggleBlock,
    toggleHiddenFrom,
    locationSharing,
    setLocationSharing,
    openProfile,
    openColetivo,
    openChatWith,
    venues,
    goToVenue,
    showToast,
    savedTunes,
    likedTunes,
    onlineUids,
  } = useApp();
  const [view, setView] = useState<ProfileView>('main');
  const [postTab, setPostTab] = useState<'posts' | 'reposts' | 'saved'>('posts');
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  // Folha de opções da foto/capa do próprio perfil (Trocar/Editar/Remover).
  const [photoSheet, setPhotoSheet] = useState<'photoUrl' | 'bannerUrl' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  // Música fixada: arquivo enviado nesta sessão e estado do player da pílula.
  const [pinnedFile, setPinnedFile] = useState<UploadedFileInfo | null>(null);
  // Prévia local de foto/capa enquanto o upload pro Storage não termina:
  // data URL nunca vai pro updateMe (que persiste no Firestore).
  const [mediaPreview, setMediaPreview] = useState<{ photoUrl?: string; bannerUrl?: string }>({});
  const [pinnedPlaying, setPinnedPlaying] = useState(false);
  const pinnedAudioRef = useRef<HTMLAudioElement | null>(null);
  const pinnedSynthRef = useRef<SynthTunePlayer | null>(null);

  const stopPinned = () => {
    pinnedAudioRef.current?.pause();
    pinnedSynthRef.current?.pause();
    setPinnedPlaying(false);
  };

  // Player da biblioteca/decks tocando pausa a música fixada, e vice-versa.
  useEffect(
    () =>
      registerAudioFocus('pinned-music', 'pinned', () => {
        pinnedAudioRef.current?.pause();
        pinnedSynthRef.current?.pause();
        setPinnedPlaying(false);
      }),
    [],
  );

  // Trocou de perfil ou de música fixada: para o que estava tocando.
  const pinnedKey = `${viewingUid ?? me?.uid ?? ''}:${
    (viewingUid ? users[viewingUid] : me)?.pinnedMusic?.tuneId ??
    (viewingUid ? users[viewingUid] : me)?.pinnedMusic?.audioUrl ??
    (viewingUid ? users[viewingUid] : me)?.pinnedMusic?.title ??
    ''
  }`;
  useEffect(() => {
    stopPinned();
    pinnedAudioRef.current = null;
    pinnedSynthRef.current = null;
  }, [pinnedKey]);

  // O dub sintetizado para sozinho no fim: reflete isso no giro do disco.
  useEffect(() => {
    if (!pinnedPlaying) return;
    const id = window.setInterval(() => {
      if (pinnedSynthRef.current && !pinnedSynthRef.current.playing) setPinnedPlaying(false);
    }, 500);
    return () => window.clearInterval(id);
  }, [pinnedPlaying]);

  // Salva foto/capa já recortada pelo editor, com prévia local imediata;
  // o valor gravado é a URL do Cloudinary. Erro sobe para a folha do
  // editor mostrar e continuar aberta.
  const saveImageFile = async (
    field: 'photoUrl' | 'bannerUrl',
    file: File,
    successMessage: string,
  ) => {
    if (isFirebaseConfigured && me) {
      const previewUrl = await readAsDataUrl(file);
      setMediaPreview((prev) => ({ ...prev, [field]: previewUrl }));
    }
    try {
      const url = await uploadOrDataUrl(me?.uid, 'profile', file, true);
      updateMe({ [field]: url });
      showToast(successMessage);
    } finally {
      setMediaPreview((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const removeImage = (field: 'photoUrl' | 'bannerUrl') => {
    // '' (não undefined): o sanitize do backend apaga undefined e a remoção
    // não persistiria no Firestore; vazio é falsy em toda exibição.
    updateMe({ [field]: '' });
    setMediaPreview((prev) => ({ ...prev, [field]: undefined }));
    showToast(field === 'photoUrl' ? 'Foto removida' : 'Capa removida');
  };

  const user = viewingUid ? users[viewingUid] : me;
  if (!viewingUid && !me) return <LoggedOut />;
  if (!user)
    return (
      <div className="page">
        <p className="muted">Perfil não encontrado.</p>
      </div>
    );

  const isMe = me?.uid === user.uid;
  const pinnedColetivo = user.pinnedColetivoId
    ? coletivos.find((c) => c.id === user.pinnedColetivoId)
    : undefined;
  const userPosts = posts.filter((p) => p.authorUid === user.uid);
  const reposts = posts.filter((p) => p.repostedByMe && isMe);
  const saved = posts.filter((p) => p.savedByMe && isMe);
  const tabPosts = postTab === 'posts' ? userPosts : postTab === 'reposts' ? reposts : saved;
  const iFollow = following.has(user.uid);
  const requested = followRequested.has(user.uid);
  const canSeePosts = !user.isPrivate || isMe || iFollow;
  // Mini mapa pessoal: só os locais favoritados desta pessoa, na ordem salva.
  const favoriteVenues = (user.favoriteVenueIds ?? [])
    .map((id) => venues.find((venue) => venue.id === id))
    .filter((venue): venue is NonNullable<typeof venue> => Boolean(venue));
  const showFavoriteMap = user.showFavoriteMap === true; // desativado por padrão
  // A seção só existe com a opção ativada E locais favoritados: sem favoritos
  // ou com o mapa oculto, não aparece nada no perfil — nem título, nem vazio.
  const canSeeFavoriteMap =
    canSeePosts && !blocked.has(user.uid) && showFavoriteMap && favoriteVenues.length > 0;
  const mutual = Object.values(users)
    .filter((u) => following.has(u.uid) && u.uid !== user.uid && u.uid !== me?.uid)
    .slice(0, 2);

  // Folha Trocar/Editar/Remover da foto e da capa — só no próprio perfil.
  // Foto de outra pessoa continua só visualizando (photoViewer).
  const photoSheetEl =
    isMe && photoSheet ? (
      <PhotoEditorSheet
        title={photoSheet === 'photoUrl' ? 'Foto de perfil' : 'Capa do perfil'}
        currentUrl={(photoSheet === 'photoUrl' ? user.photoUrl : user.bannerUrl) || undefined}
        aspect={photoSheet === 'photoUrl' ? 1 : 3}
        round={photoSheet === 'photoUrl'}
        onClose={() => setPhotoSheet(null)}
        onSaveFile={(file) =>
          saveImageFile(
            photoSheet,
            file,
            photoSheet === 'photoUrl' ? 'Foto atualizada!' : 'Capa atualizada!',
          )
        }
        onRemove={async () => removeImage(photoSheet)}
      />
    ) : null;
  const effectivePhotoUrl = (isMe ? mediaPreview.photoUrl : undefined) ?? user.photoUrl;
  const effectiveBannerUrl = (isMe ? mediaPreview.bannerUrl : undefined) ?? user.bannerUrl;

  // Favoritas = tunes salvas + curtidas, sem repetir, salvas primeiro.
  const favoriteTunes = [...savedTunes, ...likedTunes].filter(
    (tune, i, all) => all.findIndex((t) => t.id === tune.id) === i,
  );

  // A pílula toca quando há áudio: arquivo enviado ou tune favoritada.
  const pinnedTune = user.pinnedMusic?.tuneId
    ? posts.find((p) => p.tune?.id === user.pinnedMusic?.tuneId)?.tune
    : undefined;
  const pinnedPlayable = Boolean(user.pinnedMusic?.audioUrl || pinnedTune);
  const togglePinnedPlay = () => {
    const pinned = user.pinnedMusic;
    if (!pinned) return;
    if (pinnedPlaying) {
      stopPinned();
      return;
    }
    claimAudioFocus('pinned');
    if (pinned.audioUrl) {
      if (!pinnedAudioRef.current) {
        pinnedAudioRef.current = new Audio(pinned.audioUrl);
        pinnedAudioRef.current.onended = () => setPinnedPlaying(false);
      }
      void pinnedAudioRef.current.play();
      setPinnedPlaying(true);
    } else if (pinnedTune) {
      if (!pinnedSynthRef.current) {
        pinnedSynthRef.current = new SynthTunePlayer(pinnedTune.seed, pinnedTune.durationSec);
      }
      pinnedSynthRef.current.play();
      setPinnedPlaying(true);
    }
  };

  if (view === 'stats' && isMe) return <StatsView user={user} onBack={() => setView('main')} />;

  if (view === 'settings' && isMe) {
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setView('main')}>
          <ChevronLeftIcon size={20} /> Perfil
        </button>
        <h1 className="page-title">Configurações</h1>
        <div className="settings-list">
          <button type="button" className="list-row" onClick={() => setView('edit')}>
            <span className="list-row-main">
              <strong>Editar perfil</strong>
            </span>
          </button>
          <button type="button" className="list-row" onClick={() => setView('privacy')}>
            <ShieldIcon size={20} />
            <span className="list-row-main">
              <strong>Privacidade</strong>
            </span>
          </button>
          <button type="button" className="list-row" onClick={() => setView('stats')}>
            <ChartIcon size={20} />
            <span className="list-row-main">
              <strong>Estatísticas</strong>
            </span>
          </button>
          <button
            type="button"
            className="list-row"
            onClick={() => {
              const next = user.accountType === 'commercial' ? 'normal' : 'commercial';
              updateMe({ accountType: next });
              showToast(
                next === 'commercial'
                  ? 'Conta comercial ativada: cadastre seu local no Mapa'
                  : 'Conta normal ativada',
              );
            }}
          >
            <StoreIcon size={20} />
            <span className="list-row-main">
              <strong>
                {user.accountType === 'commercial'
                  ? 'Mudar para conta Normal'
                  : 'Mudar conta para Comercial'}
              </strong>
            </span>
          </button>
          <button type="button" className="list-row" onClick={toggleTheme}>
            {theme === 'dark' ? <SunIcon size={20} /> : <MoonIcon size={20} />}
            <span className="list-row-main">
              <strong>{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</strong>
            </span>
          </button>
          <button type="button" className="list-row list-row--danger" onClick={logout}>
            <LogoutIcon size={20} />
            <span className="list-row-main">
              <strong>Sair da conta</strong>
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (view === 'edit' && isMe) {
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setView('settings')}>
          <ChevronLeftIcon size={20} /> Configurações
        </button>
        <h1 className="page-title">Editar perfil</h1>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            setView('main');
            showToast('Perfil atualizado!');
          }}
        >
          <div className="edit-media">
            <span className="edit-media-label">Capa</span>
            <div className="edit-banner-wrap">
              <div
                className="edit-banner-preview is-editable"
                role="button"
                tabIndex={0}
                aria-label="Alterar capa do perfil"
                onClick={() => setPhotoSheet('bannerUrl')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPhotoSheet('bannerUrl');
                  }
                }}
                style={{
                  backgroundImage: effectiveBannerUrl
                    ? `url(${effectiveBannerUrl})`
                    : `linear-gradient(140deg, hsl(${user.bannerHue} 60% 34%), hsl(${(user.bannerHue + 80) % 360} 65% 18%))`,
                }}
              />
              <PhotoCameraButton
                label="Alterar capa do perfil"
                onClick={() => setPhotoSheet('bannerUrl')}
              />
            </div>
            <div className="edit-media-actions">
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => setPhotoSheet('bannerUrl')}
              >
                <CameraIcon size={16} /> Alterar capa
              </button>
            </div>
          </div>
          <label>
            Cor da capa (sem foto)
            <input
              type="range"
              min={0}
              max={360}
              value={user.bannerHue}
              onChange={(e) => updateMe({ bannerHue: Number(e.target.value) })}
            />
          </label>
          <div className="edit-media">
            <span className="edit-media-label">Foto de perfil</span>
            <div className="edit-media-actions">
              <span className="photo-edit-wrap">
                <Avatar
                  name={user.name}
                  hue={user.bannerHue}
                  photoUrl={effectivePhotoUrl || undefined}
                  size={52}
                  onClick={() => setPhotoSheet('photoUrl')}
                  label="Alterar foto de perfil"
                />
                <PhotoCameraButton
                  small
                  label="Alterar foto de perfil"
                  onClick={() => setPhotoSheet('photoUrl')}
                />
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => setPhotoSheet('photoUrl')}
              >
                <CameraIcon size={16} /> Alterar foto
              </button>
            </div>
          </div>
          <label>
            Nome
            <input value={user.name} onChange={(e) => updateMe({ name: e.target.value })} />
          </label>
          <label>
            @
            <input
              value={user.username}
              onChange={(e) => updateMe({ username: e.target.value.replace(/^@/, '') })}
            />
          </label>
          <label>
            Bio
            <textarea
              value={user.bio}
              rows={3}
              onChange={(e) => updateMe({ bio: e.target.value })}
            />
          </label>
          <label>
            Coletivo favorito (fixado)
            <select
              value={user.pinnedColetivoId ?? ''}
              onChange={(e) => updateMe({ pinnedColetivoId: e.target.value || undefined })}
            >
              <option value="">Nenhum</option>
              {coletivos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="pinned-music-edit">
            <span className="edit-media-label">Música fixada</span>
            <UploadArea
              accept="audio/*"
              kind="audio"
              hint="Música do celular"
              file={
                pinnedFile ??
                (user.pinnedMusic?.fileName
                  ? { name: user.pinnedMusic.fileName, size: user.pinnedMusic.fileSize }
                  : null)
              }
              onFile={async (file) => {
                setPinnedFile({ name: file.name, size: file.size, type: file.type });
                try {
                  // Sobe a mídia (Cloudinary) e salva a URL.
                  const audioUrl = await uploadMedia(user.uid, 'tunes', file);
                  updateMe({
                    pinnedMusic: {
                      title: file.name.replace(/\.\w+$/, ''),
                      artist: user.pinnedMusic?.artist ?? '',
                      audioUrl,
                      fileName: file.name,
                      fileSize: file.size,
                    },
                  });
                  showToast('Música fixada atualizada!');
                } catch {
                  setPinnedFile(null);
                  showToast('Não consegui enviar a música. Tenta de novo.');
                }
              }}
              onRemove={() => {
                setPinnedFile(null);
                updateMe({ pinnedMusic: undefined });
              }}
            />
            <div className="form-row">
              <label>
                Título da música
                <input
                  value={user.pinnedMusic?.title ?? ''}
                  onChange={(e) =>
                    updateMe({
                      pinnedMusic: {
                        ...user.pinnedMusic,
                        title: e.target.value,
                        artist: user.pinnedMusic?.artist ?? '',
                      },
                    })
                  }
                />
              </label>
              <label>
                Artista
                <input
                  value={user.pinnedMusic?.artist ?? ''}
                  onChange={(e) =>
                    updateMe({
                      pinnedMusic: {
                        ...user.pinnedMusic,
                        title: user.pinnedMusic?.title ?? '',
                        artist: e.target.value,
                      },
                    })
                  }
                />
              </label>
            </div>
            <span className="edit-media-label">Ou escolha das suas favoritas</span>
            {favoriteTunes.length === 0 ? (
              <p className="muted">
                Você ainda não favoritou nenhuma tune. Salve ou curta uma tune no feed pra ela
                aparecer aqui.
              </p>
            ) : (
              <div className="favorite-tunes">
                {favoriteTunes.map((tune) => {
                  const selected = user.pinnedMusic?.tuneId === tune.id;
                  return (
                    <button
                      key={tune.id}
                      type="button"
                      className={`favorite-tune${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setPinnedFile(null);
                        updateMe({
                          pinnedMusic: {
                            title: tune.title,
                            artist: tune.artist,
                            coverUrl: tune.coverUrl,
                            coverHue: tune.coverHue,
                            tuneId: tune.id,
                            audioUrl: tune.audioUrl,
                          },
                        });
                        showToast('Música fixada atualizada!');
                      }}
                    >
                      <VinylDisc coverUrl={tune.coverUrl} hue={tune.coverHue} size={40} />
                      <span className="list-row-main">
                        <strong>{tune.title}</strong>
                        <small>{tune.artist}</small>
                      </span>
                      {selected && <CheckIcon size={18} />}
                    </button>
                  );
                })}
              </div>
            )}
            {user.pinnedMusic?.title && (
              <button
                type="button"
                className="btn btn--ghost btn--small btn--danger-ghost pinned-music-remove"
                onClick={() => {
                  setPinnedFile(null);
                  updateMe({ pinnedMusic: undefined });
                  showToast('Música fixada removida');
                }}
              >
                <TrashIcon size={16} /> Remover música fixada
              </button>
            )}
          </div>
          <button type="submit" className="btn btn--primary btn--block">
            Salvar
          </button>
        </form>
        {photoSheetEl}
      </div>
    );
  }

  if (view === 'privacy' && isMe) {
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setView('settings')}>
          <ChevronLeftIcon size={20} /> Configurações
        </button>
        <h1 className="page-title">Privacidade</h1>
        <div className="switch-row">
          <span>
            <strong>Perfil privado</strong>
            <small>Só seguidores aprovados veem seus posts</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={user.isPrivate}
            aria-label="Perfil privado"
            className={`switch${user.isPrivate ? ' is-on' : ''}`}
            onClick={() => updateMe({ isPrivate: !user.isPrivate })}
          >
            <span />
          </button>
        </div>

        <div className="switch-row">
          <span>
            <strong>Compartilhar localização no mapa</strong>
            <small>Quem te segue pode te ver no mapa</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={locationSharing}
            aria-label="Compartilhar localização no mapa"
            className={`switch${locationSharing ? ' is-on' : ''}`}
            onClick={() => setLocationSharing(!locationSharing)}
          >
            <span />
          </button>
        </div>

        <div className="switch-row">
          <span>
            <strong>Mostrar mapa de locais favoritos</strong>
            <small>Seu mini mapa pessoal aparece no seu perfil</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={user.showFavoriteMap === true}
            aria-label="Mostrar mapa de locais favoritos"
            className={`switch${user.showFavoriteMap === true ? ' is-on' : ''}`}
            onClick={() => updateMe({ showFavoriteMap: user.showFavoriteMap !== true })}
          >
            <span />
          </button>
        </div>

        <h2 className="section-label">Bloqueados</h2>
        {[...blocked].map((uid) => (
          <div key={uid} className="list-row list-row--static">
            <Avatar name={users[uid].name} hue={users[uid].bannerHue} size={38} />
            <span className="list-row-main">
              <strong>{users[uid].name}</strong>
              <small>@{users[uid].username}</small>
            </span>
            <button
              type="button"
              className="btn btn--small btn--ghost"
              onClick={() => toggleBlock(uid)}
            >
              Desbloquear
            </button>
          </div>
        ))}
        {blocked.size === 0 && <p className="muted">Ninguém bloqueado.</p>}

        <h2 className="section-label">Ocultando posts e localização de</h2>
        {[...hiddenFrom].map((uid) => (
          <div key={uid} className="list-row list-row--static">
            <Avatar name={users[uid].name} hue={users[uid].bannerHue} size={38} />
            <span className="list-row-main">
              <strong>{users[uid].name}</strong>
              <small>@{users[uid].username}</small>
            </span>
            <button
              type="button"
              className="btn btn--small btn--ghost"
              onClick={() => toggleHiddenFrom(uid)}
            >
              Mostrar de novo
            </button>
          </div>
        ))}
        {hiddenFrom.size === 0 && <p className="muted">Ninguém.</p>}
      </div>
    );
  }

  if ((view === 'followers' || view === 'following') && isMe) {
    // "Seguindo" sai do conjunto real de quem sigo; a lista de seguidores
    // não tem fonte no store ainda, então mantém a listagem atual.
    const list = Object.values(users).filter(
      (u) => u.uid !== user.uid && u.username && (view === 'followers' || following.has(u.uid)),
    );
    return (
      <div className="page">
        <button type="button" className="back-btn" onClick={() => setView('main')}>
          <ChevronLeftIcon size={20} /> Perfil
        </button>
        <h1 className="page-title">{view === 'followers' ? 'Seguidores' : 'Seguindo'}</h1>
        {list.map((u) => (
          <button key={u.uid} type="button" className="list-row" onClick={() => openProfile(u.uid)}>
            <Avatar name={u.name} hue={u.bannerHue} photoUrl={u.photoUrl || undefined} size={42} online={onlineUids.has(u.uid)} />
            <span className="list-row-main">
              <strong>{u.name}</strong>
              <small>@{u.username}</small>
            </span>
          </button>
        ))}
        {list.length === 0 && (
          <p className="muted empty-note">
            {view === 'following' ? 'Você ainda não segue ninguém.' : 'Nenhum seguidor ainda.'}
          </p>
        )}
        <SuggestedPeople inPage />
      </div>
    );
  }

  return (
    <div className="page page--profile">
      <div
        className={`profile-banner${effectiveBannerUrl ? ' has-photo' : ''}${isMe ? ' is-editable' : ''}`}
        role={isMe ? 'button' : undefined}
        tabIndex={isMe ? 0 : undefined}
        aria-label={isMe ? 'Alterar capa do perfil' : undefined}
        onClick={isMe ? () => setPhotoSheet('bannerUrl') : undefined}
        onKeyDown={
          isMe
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setPhotoSheet('bannerUrl');
                }
              }
            : undefined
        }
        style={{
          backgroundImage: effectiveBannerUrl
            ? `url(${effectiveBannerUrl})`
            : `linear-gradient(140deg, hsl(${user.bannerHue} 60% 34%), hsl(${(user.bannerHue + 80) % 360} 65% 18%))`,
        }}
      >
        {viewingUid && (
          <button
            type="button"
            className="profile-back-btn"
            onClick={(e) => {
              e.stopPropagation();
              openProfile(null);
            }}
            aria-label="Voltar"
          >
            <ChevronLeftIcon size={20} /> Voltar
          </button>
        )}
        {isMe && (
          <PhotoCameraButton
            label="Alterar capa do perfil"
            onClick={() => setPhotoSheet('bannerUrl')}
          />
        )}
        {isMe ? (
          <button
            type="button"
            className="gear-btn"
            onClick={(e) => {
              e.stopPropagation();
              setView('settings');
            }}
            aria-label="Configurações do perfil"
          >
            <GearIcon size={20} />
          </button>
        ) : (
          me && (
            <button
              type="button"
              className="gear-btn"
              onClick={() => {
                setConfirmBlock(false);
                setMenuOpen(true);
              }}
              aria-label={`Opções sobre @${user.username}`}
              aria-haspopup="menu"
            >
              <DotsIcon size={20} />
            </button>
          )
        )}
      </div>

      <div className="profile-head">
        <span className="photo-edit-wrap">
          <Avatar
            name={user.name}
            hue={user.bannerHue}
            photoUrl={effectivePhotoUrl || undefined}
            size={84}
            online={onlineUids.has(user.uid)}
            onClick={() => (isMe ? setPhotoSheet('photoUrl') : setPhotoViewerOpen(true))}
            label={isMe ? 'Alterar foto de perfil' : `Ver foto de ${user.name}`}
          />
          {isMe && (
            <PhotoCameraButton
              label="Alterar foto de perfil"
              onClick={() => setPhotoSheet('photoUrl')}
            />
          )}
        </span>
        <h1 className="profile-name">
          {user.name}
          {user.isPrivate && <LockIcon size={17} />}
          {pinnedColetivo && (
            <ColetivoAvatar
              name={pinnedColetivo.name}
              hue={pinnedColetivo.hue}
              photoUrl={pinnedColetivo.photoUrl || undefined}
              size={34}
              onClick={() => openColetivo(pinnedColetivo.id)}
            />
          )}
        </h1>
        <p className="muted">@{user.username}</p>
        {user.pinnedMusic?.title &&
          (pinnedPlayable ? (
            <button
              type="button"
              className="music-pill"
              onClick={togglePinnedPlay}
              aria-label={
                pinnedPlaying
                  ? `Pausar ${user.pinnedMusic.title}`
                  : `Tocar ${user.pinnedMusic.title}`
              }
              aria-pressed={pinnedPlaying}
            >
              <VinylDisc
                coverUrl={user.pinnedMusic.coverUrl}
                hue={user.pinnedMusic.coverHue ?? user.bannerHue}
                size={30}
                spinning={pinnedPlaying}
              />
              <span className="music-pill-text">
                {user.pinnedMusic.title}
                {user.pinnedMusic.artist ? ` • ${user.pinnedMusic.artist}` : ''}
              </span>
              {pinnedPlaying ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
            </button>
          ) : (
            <span className="music-pill">
              <VinylDisc
                coverUrl={user.pinnedMusic.coverUrl}
                hue={user.pinnedMusic.coverHue ?? user.bannerHue}
                size={30}
              />
              <span className="music-pill-text">
                {user.pinnedMusic.title}
                {user.pinnedMusic.artist ? ` • ${user.pinnedMusic.artist}` : ''}
              </span>
            </span>
          ))}
        <p className="profile-bio">{user.bio}</p>

        {!isMe && mutual.length > 0 && (
          <p className="muted">
            Seguido por {mutual.map((u) => `@${u.username}`).join(', ')} que você segue
          </p>
        )}

        <div className="profile-counts">
          <span>
            <strong>{user.postsCount}</strong> posts
          </span>
          <button type="button" onClick={() => isMe && setView('followers')}>
            <strong>{formatCount(user.followers)}</strong> seguidores
          </button>
          <button type="button" onClick={() => isMe && setView('following')}>
            <strong>{formatCount(user.following)}</strong> seguindo
          </button>
        </div>

        {!isMe && me && !blocked.has(user.uid) && (
          <div className="profile-actions">
            <button
              type="button"
              className={`btn ${iFollow || requested ? 'btn--ghost' : 'btn--primary'}`}
              onClick={() => toggleFollow(user.uid)}
            >
              {iFollow
                ? 'Seguindo'
                : requested
                  ? 'Solicitado'
                  : user.isPrivate
                    ? 'Solicitar seguir'
                    : 'Seguir'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => openChatWith(user.uid)}>
              Mensagem
            </button>
          </div>
        )}

        {canSeeFavoriteMap && (
          <section className="favorite-map" aria-label="Locais favoritos">
            <div className="favorite-map-head">
              <h2>
                <StarIcon size={17} filled />
                Locais favoritos
                <span>{favoriteVenues.length}</span>
              </h2>
            </div>
            <div className="favorite-map-frame">
              <Suspense fallback={<div className="favorite-map-canvas favorite-map-loading" />}>
                <FavoriteVenuesMap venues={favoriteVenues} theme={theme} onSelect={goToVenue} />
              </Suspense>
            </div>
          </section>
        )}
      </div>

      {/* Depois de seguir alguém, sugere outras pessoas (estilo Instagram). */}
      {!isMe && me && iFollow && !blocked.has(user.uid) && <SuggestedPeople />}

      {!isMe && blocked.has(user.uid) ? (
        <div className="private-box">
          <BanIcon size={34} />
          <h2>Você bloqueou @{user.username}</h2>
          <p className="muted">
            Essa pessoa não vê nada do seu perfil. Para desfazer, toque nos três pontinhos no topo
            ou vá em Configurações → Privacidade.
          </p>
        </div>
      ) : canSeePosts ? (
        <>
          <div className="profile-tabs" role="tablist" aria-label="Posts do perfil">
            <button
              type="button"
              role="tab"
              aria-selected={postTab === 'posts'}
              aria-label="Posts"
              className={postTab === 'posts' ? 'is-active' : ''}
              onClick={() => setPostTab('posts')}
            >
              <GridIcon size={24} />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={postTab === 'reposts'}
              aria-label="Reposts"
              className={postTab === 'reposts' ? 'is-active' : ''}
              onClick={() => setPostTab('reposts')}
            >
              <RepostIcon size={24} />
            </button>
            {isMe && (
              <button
                type="button"
                role="tab"
                aria-selected={postTab === 'saved'}
              aria-label="Salvos"
                className={postTab === 'saved' ? 'is-active' : ''}
                onClick={() => setPostTab('saved')}
              >
                <BookmarkIcon size={24} />
              </button>
            )}
          </div>
          {/* Área de criar: só no próprio perfil e só na aba Posts, abaixo das abas e antes dos posts. */}
          {isMe && postTab === 'posts' && <CreateBar />}
          {tabPosts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
          {tabPosts.length === 0 && <p className="muted empty-note">Nada por aqui ainda.</p>}
        </>
      ) : (
        <div className="private-box">
          <LockIcon size={34} />
          <h2>Conta privada</h2>
          <p className="muted">Siga @{user.username} para ver os posts.</p>
        </div>
      )}

      {menuOpen && !isMe && me && (
        <div
          className="profile-menu"
          role="dialog"
          aria-modal="true"
          aria-label={`Opções sobre @${user.username}`}
        >
          <button
            type="button"
            className="profile-menu-backdrop"
            onClick={() => setMenuOpen(false)}
            aria-label="Fechar menu"
          />
          <div className="profile-menu-card" role="menu">
            <div className="profile-menu-head">
              <Avatar name={user.name} hue={user.bannerHue} photoUrl={user.photoUrl} size={40} />
              <span className="list-row-main">
                <strong>{user.name}</strong>
                <small>@{user.username}</small>
              </span>
              <button
                type="button"
                className="profile-menu-close"
                onClick={() => setMenuOpen(false)}
                aria-label="Fechar"
              >
                <XIcon size={18} />
              </button>
            </div>

            {confirmBlock ? (
              <div className="profile-menu-confirm">
                <strong>Bloquear @{user.username}?</strong>
                <p className="muted">
                  Essa pessoa não vai ver nada do seu perfil: nem posts, nem localização, nem
                  coletivos. Você pode desbloquear quando quiser, aqui ou em Privacidade.
                </p>
                <div className="profile-menu-confirm-actions">
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => setConfirmBlock(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn--danger"
                    onClick={() => {
                      toggleBlock(user.uid);
                      setConfirmBlock(false);
                      setMenuOpen(false);
                      showToast(`@${user.username} bloqueado`);
                    }}
                  >
                    Bloquear
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={hiddenFrom.has(user.uid)}
                  className="profile-menu-item"
                  onClick={() => {
                    const wasHidden = hiddenFrom.has(user.uid);
                    toggleHiddenFrom(user.uid);
                    showToast(
                      wasHidden
                        ? `Restrição removida: @${user.username} volta a ver seus posts e localização`
                        : `Posts e localização restringidos para @${user.username}`,
                    );
                  }}
                >
                  <EyeOffIcon size={20} />
                  <span className="list-row-main">
                    <strong>Restringir posts e localização</strong>
                    <small>
                      {hiddenFrom.has(user.uid)
                        ? 'Restrito: essa pessoa não vê seus posts nem sua localização. Toque para desfazer.'
                        : 'Oculta seus posts e sua localização dessa pessoa, mesmo se seguirem um ao outro.'}
                    </small>
                  </span>
                  <span
                    className={`switch${hiddenFrom.has(user.uid) ? ' is-on' : ''}`}
                    aria-hidden="true"
                  >
                    <span />
                  </span>
                </button>

                {blocked.has(user.uid) ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-menu-item"
                    onClick={() => {
                      toggleBlock(user.uid);
                      setMenuOpen(false);
                      showToast(`@${user.username} desbloqueado`);
                    }}
                  >
                    <BanIcon size={20} />
                    <span className="list-row-main">
                      <strong>Desbloquear @{user.username}</strong>
                      <small>Bloqueado: essa pessoa não vê nada do seu perfil.</small>
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-menu-item profile-menu-item--danger"
                    onClick={() => setConfirmBlock(true)}
                  >
                    <BanIcon size={20} />
                    <span className="list-row-main">
                      <strong>Bloquear @{user.username}</strong>
                      <small>Essa pessoa não vai poder ver nada do seu perfil.</small>
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {photoSheetEl}

      {photoViewerOpen && (
        <div
          className="photo-viewer"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto de ${user.name}`}
        >
          <button
            type="button"
            className="photo-viewer-backdrop"
            onClick={() => setPhotoViewerOpen(false)}
            aria-label="Fechar foto"
          />
          <div className="photo-viewer-content">
            <Avatar name={user.name} hue={user.bannerHue} photoUrl={user.photoUrl} size={280} />
            <strong>{user.name}</strong>
            <small>@{user.username}</small>
          </div>
          <button
            type="button"
            className="photo-viewer-close"
            onClick={() => setPhotoViewerOpen(false)}
            aria-label="Fechar"
          >
            <XIcon size={22} />
          </button>
        </div>
      )}
    </div>
  );
}
