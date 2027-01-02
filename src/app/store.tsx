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
import {
  appendMessageToConversation,
  appendMessageToPerson,
  mergeBackendConversations,
} from '../lib/conversations';
import { loadLastNavigation, saveLastMixerPart, saveLastTab } from '../lib/navigationState';
import { mergeBackendUsers } from '../lib/sessionProfile';
import { isFirebaseConfigured } from '../services/firebase/env';
import type {
  AppNotification,
  Coletivo,
  Conversation,
  Flyer,
  MixerPart,
  Playlist,
  Post,
  Tab,
  Tune,
  UserProfile,
  Venue,
} from '../types';

export type Theme = 'dark' | 'light';

/**
 * Estado da sessão:
 * - 'loading': Firebase Auth ainda resolvendo a sessão salva (e, se logado,
 *   o perfil ainda não confirmado) — mostrar só tela neutra de carregamento,
 *   nunca a tela de deslogado.
 * - 'signed-in': logado confirmado (perfil pode ainda não existir no
 *   primeiro acesso, aguardando escolha do @).
 * - 'signed-out': deslogado confirmado — só aqui aparece "Continuar com Google".
 * - 'unconfigured': sem Firebase configurado — tela neutra de indisponível.
 * - 'error': não deu para resolver a sessão/conectar — tela neutra de indisponível.
 */
export type AuthStatus = 'loading' | 'signed-in' | 'signed-out' | 'unconfigured' | 'error';
export type CreateKind = 'text' | 'photo' | 'video' | 'post' | 'tune' | 'flyer' | 'coletivo' | null;
export type { MixerPart };

/** O que o seletor de destino vai enviar: um post ou um flyer. */
export type SendTarget =
  { kind: 'post'; id: string } | { kind: 'flyer'; id: string } | { kind: 'playlist'; id: string };

interface AppStore {
  tab: Tab;
  setTab: (tab: Tab) => void;
  mixerPart: MixerPart;
  setMixerPart: (part: MixerPart) => void;
  /** Vai direto para Mixer > Biblioteca (barra flutuante do player). */
  openLibrary: () => void;
  theme: Theme;
  toggleTheme: () => void;
  authStatus: AuthStatus;
  /**
   * Snapshots iniciais prontos (perfil, posts, coletivos, flyers e, logado,
   * following/likes/etc.): a tela de carregamento só revela o sistema
   * depois disso, sem piscar estados intermediários errados.
   */
  dataReady: boolean;
  /** Uid da sessão Firebase (null deslogado); `me` é o perfil desse uid. */
  meUid: string | null;
  me: UserProfile | null;
  users: Record<string, UserProfile>;
  posts: Post[];
  flyers: Flyer[];
  venues: Venue[];
  coletivos: Coletivo[];
  onlineUids: Set<string>;
  /** Quem está digitando: uid -> conversa + epoch do último sinal. */
  typingByUid: Record<string, { conversationId: string; atMs: number }>;
  conversations: Conversation[];
  notifications: AppNotification[];
  unreadNotifications: number;
  following: Set<string>;
  followRequested: Set<string>;
  /** Quem foi seguido nesta sessão; só confirma a ação nos posts até atualizar a página. */
  justFollowed: Set<string>;
  /** Solicitações feitas nesta sessão; seguem a mesma regra visual nos posts. */
  justFollowRequested: Set<string>;
  blocked: Set<string>;
  hiddenFrom: Set<string>;
  locationSharing: boolean;
  setLocationSharing: (v: boolean) => void;
  toast: string | null;
  showToast: (msg: string) => void;
  /**
   * Publicação em segundo plano: a folha de criar fecha na hora e a
   * barrinha abaixo do header mostra compressão/upload até postar.
   */
  publishing: { label: string; percent: number } | null;
  setPublishing: (v: { label: string; percent: number } | null) => void;
  // navegação interna
  profileUid: string | null;
  openProfile: (uid: string | null) => void;
  coletivoId: string | null;
  openColetivo: (id: string | null) => void;
  conversationId: string | null;
  openConversation: (id: string | null) => void;
  openChatWith: (uid: string) => void;
  focusVenueId: string | null;
  goToVenue: (venueId: string) => void;
  clearFocusVenue: () => void;
  focusFlyer: Flyer | null;
  goToFlyer: (flyer: Flyer) => void;
  clearFocusFlyer: () => void;
  focusPostId: string | null;
  goToPost: (postId: string) => void;
  clearFocusPost: () => void;
  // overlays
  notificationsOpen: boolean;
  setNotificationsOpen: (v: boolean) => void;
  createKind: CreateKind;
  /** Coletivo de destino quando o criar foi aberto de dentro de um grupo. */
  createColetivoId: string | null;
  setCreateKind: (k: CreateKind, coletivoId?: string | null) => void;
  composerDraft: string;
  setComposerDraft: (text: string) => void;
  sendTarget: SendTarget | null;
  setSendTarget: (target: SendTarget | null) => void;
  // ações
  /**
   * Entra com um perfil real já confirmado (login Google com perfil
   * existente ou conta recém-criada): fixa o perfil local até o snapshot
   * do Firestore trazê-lo, sem voltar para a tela de login.
   */
  enterWithProfile: (profile: UserProfile) => void;
  /** @deprecated Alias de enterWithProfile; migrar os usos e remover. */
  logout: () => void;
  updateMe: (patch: Partial<UserProfile>) => void;
  toggleLike: (postId: string) => void;
  toggleRepost: (postId: string) => void;
  toggleSave: (postId: string) => void;
  addComment: (postId: string, text: string) => void;
  addPost: (post: Post) => void;
  /** Exclui publicação própria de verdade (some do feed e do servidor). */
  deletePost: (postId: string) => void;
  /** Edita publicação própria: legenda e, na tune, capa, nome e vertente. */
  editPost: (
    postId: string,
    patch: {
      text: string;
      tuneCoverUrl?: string;
      tuneTitle?: string;
      tuneVertente?: string | null;
    },
  ) => void;
  addFlyer: (flyer: Flyer) => void;
  addColetivo: (coletivo: Coletivo) => void;
  toggleJoinColetivo: (id: string) => void;
  /** Dono edita nome/descrição/privacidade do coletivo. */
  updateColetivo: (
    id: string,
    patch: Partial<Pick<Coletivo, 'name' | 'description' | 'isPrivate'>>,
  ) => void;
  /** Dono/admin aprova ou recusa solicitação de entrada. */
  decideJoinRequest: (id: string, requesterUid: string, approve: boolean) => void;
  /** Dono/admin expulsa um membro. */
  expelColetivoMember: (id: string, targetUid: string) => void;
  /** Só o dono dá/remove administrador. */
  setColetivoAdmin: (id: string, targetUid: string, admin: boolean) => void;
  /** Só o dono define/remove cargo personalizado (só o nome). */
  setColetivoCustomRole: (id: string, targetUid: string, role: string | null) => void;
  /** Membro/admin sai do grupo (dono não sai: precisa excluir/transferir). */
  leaveColetivo: (id: string) => void;
  addVenue: (venue: Venue) => void;
  /** Favorita/desfavorita um local fixo no mini mapa pessoal do perfil. */
  toggleFavoriteVenue: (venueId: string) => void;
  sendPostToPerson: (postId: string, uid: string) => void;
  sendPostToColetivo: (postId: string, coletivoId: string) => void;
  sendFlyerToPerson: (flyerId: string, uid: string) => void;
  sendFlyerToColetivo: (flyerId: string, coletivoId: string) => void;
  playlists: Playlist[];
  savedPlaylistIds: Set<string>;
  /** Tune aguardando escolha de playlist (folha "Adicionar à playlist"). */
  playlistTune: Tune | null;
  setPlaylistTune: (tune: Tune | null) => void;
  createPlaylist: (name: string, coverUrl: string | undefined, tune?: Tune) => void;
  addTuneToPlaylist: (playlistId: string, tune: Tune) => void;
  removeTuneFromPlaylist: (playlistId: string, tuneId: string) => void;
  deletePlaylist: (playlistId: string) => void;
  toggleSavePlaylist: (playlistId: string) => void;
  publishPlaylistToFeed: (playlistId: string) => void;
  sendPlaylistToPerson: (playlistId: string, uid: string) => void;
  sendPlaylistToColetivo: (playlistId: string, coletivoId: string) => void;
  sendChatMessage: (
    conversationId: string,
    text: string,
    replyTo?: { id: string; senderUid: string; text: string },
  ) => void;
  markConversationRead: (id: string) => void;
  /** Sinal de digitando (throttle fica na tela do chat); null limpa. */
  setTyping: (conversationId: string | null) => void;
  /** Fixa/desfixa conversa no topo da lista (persistido no perfil). */
  togglePinConversation: (id: string) => void;
  /** Exclui a conversa só pra mim (volta se chegar mensagem nova). */
  deleteConversation: (id: string) => void;
  /** Exclui a própria mensagem (vira "Mensagem excluída"). */
  deleteChatMessage: (conversationId: string, messageId: string) => void;
  /** Fixa/desfixa coletivo no topo da lista (persistido no perfil). */
  togglePinColetivo: (id: string) => void;
  toggleFollow: (uid: string) => void;
  toggleBlock: (uid: string) => void;
  toggleHiddenFrom: (uid: string) => void;
  earnCredits: (amount: number) => void;
  spendCredits: (amount: number) => boolean;
  markNotificationsRead: () => void;
  /** Sirenes importadas do celular, persistidas por usuário no modo real. */
  customSirens: { id: string; name: string; audioUrl: string; kind?: 'siren' | 'sample' }[];
  addCustomSiren: (siren: {
    id: string;
    name: string;
    audioUrl: string;
    kind?: 'siren' | 'sample';
  }) => void;
  removeCustomSiren: (id: string) => void;
  /**
   * Importa sirene/sample em segundo plano (store, não a tela do Mixer):
   * trocar de aba não cancela e a barrinha abaixo do header mostra o
   * progresso, igual publicar.
   */
  importCustomSound: (file: File, name: string, kind: 'siren' | 'sample') => void;
  savedTunes: Tune[];
  likedTunes: Tune[];
  /** "Para você": toda tune postada entra na lista de recomendação. */
  recommendedTunes: Tune[];
  /** Conta 1 visualização do vídeo por sessão (dono assistindo não conta). */
  registerVideoView: (postId: string) => void;
  toggleHideLikes: (postId: string) => void;
  toggleHideViews: (postId: string) => void;
}

const StoreContext = createContext<AppStore | null>(null);

let idCounter = 1000;
/**
 * Id único também entre sessões (contador sozinho repetia post-1001 a cada
 * recarregar e o setDoc sobrescrevia o post antigo). O mesmo id é a chave
 * de idempotência: publicar duas vezes com ele não duplica.
 */
export function nextId(prefix: string): string {
  idCounter += 1;
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${random}`;
}

/** Sem Firebase configurado não há dados nem login: só tela de indisponível. */
const CONFIGURED = isFirebaseConfigured;

export function AppProvider({ children }: { children: ReactNode }) {
  // Reabre onde a pessoa estava: só aba principal e parte do Mixer.
  // Chat/coletivo aberto e folhas não são restaurados.
  const [initialNavigation] = useState(loadLastNavigation);
  const [tab, setTabState] = useState<Tab>(initialNavigation.tab);
  const [mixerPart, setMixerPart] = useState<MixerPart>(initialNavigation.mixerPart);
  const [theme, setTheme] = useState<Theme>('dark');
  // Estado inicial vazio real: tudo só aparece quando o backend emite.
  const [authStatus, setAuthStatus] = useState<AuthStatus>(CONFIGURED ? 'loading' : 'unconfigured');
  const [dataReady, setDataReady] = useState(false);
  const [users, setUsers] = useState<Record<string, UserProfile>>({});
  const [meUid, setMeUid] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [coletivos, setColetivos] = useState<Coletivo[]>([]);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [typingByUid, setTypingByUid] = useState<
    Record<string, { conversationId: string; atMs: number }>
  >({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [followRequested, setFollowRequested] = useState<Set<string>>(new Set());
  // Estado apenas em memória: ao atualizar a página, volta vazio e quem já era
  // seguido aparece nos posts só com foto e nome, sem o botão "Seguindo".
  const [justFollowed, setJustFollowed] = useState<Set<string>>(new Set());
  const [justFollowRequested, setJustFollowRequested] = useState<Set<string>>(new Set());
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [hiddenFrom, setHiddenFrom] = useState<Set<string>>(new Set());
  const [locationSharing, setLocationSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<{ label: string; percent: number } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const viewedVideoIds = useRef<Set<string>>(new Set());
  // Idempotência de publicação: id já enviado nesta sessão não publica de
  // novo, mesmo com toque repetido (o botão também trava na folha).
  const submittedIdsRef = useRef<Set<string>>(new Set());
  const claimSubmit = (id: string): boolean => {
    if (submittedIdsRef.current.has(id)) return false;
    submittedIdsRef.current.add(id);
    return true;
  };
  // Perfil recém-criado/login nesta sessão: sobrevive aos emits do backend
  // até o snapshot de users trazer o doc (senão volta pro login sem refresh).
  const localProfileRef = useRef<UserProfile | null>(null);
  const meUidRef = useRef<string | null>(null);
  // Uid da assinatura atual do backend (undefined = ainda nenhuma); evita
  // re-assinar — e voltar para 'loading' — se o auth emitir o mesmo uid.
  const subscribedUidRef = useRef<string | null | undefined>(undefined);
  const authResolvedRef = useRef(false);
  const sessionTimerRef = useRef<number | null>(null);

  const [profileUid, setProfileUid] = useState<string | null>(null);
  const [coletivoId, setColetivoId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [focusVenueId, setFocusVenueId] = useState<string | null>(null);
  const [focusFlyer, setFocusFlyer] = useState<Flyer | null>(null);
  const [focusPostId, setFocusPostId] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [createKind, setCreateKindState] = useState<CreateKind>(null);
  const [createColetivoId, setCreateColetivoId] = useState<string | null>(null);
  // Abrir o criar pode mirar um coletivo (barra de dentro do grupo); trocar
  // de aba na folha mantém o destino e fechar limpa.
  const setCreateKind = (k: CreateKind, targetColetivoId?: string | null) => {
    setCreateKindState(k);
    if (k === null) setCreateColetivoId(null);
    else if (targetColetivoId !== undefined) setCreateColetivoId(targetColetivoId);
  };
  const [composerDraft, setComposerDraft] = useState('');
  const [sendTarget, setSendTarget] = useState<SendTarget | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [savedPlaylistIds, setSavedPlaylistIds] = useState<Set<string>>(new Set());
  const [playlistTune, setPlaylistTune] = useState<Tune | null>(null);
  const [customSirens, setCustomSirens] = useState<
    { id: string; name: string; audioUrl: string; kind?: 'siren' | 'sample' }[]
  >([]);

  const me = meUid ? (users[meUid] ?? null) : null;

  useEffect(() => {
    saveLastTab(tab);
  }, [tab]);

  useEffect(() => {
    saveLastMixerPart(mixerPart);
  }, [mixerPart]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  /** Executa ação no Firestore; erro vira aviso curto, sem tela branca. */
  const backend = useCallback(
    (fn: (m: typeof import('../services/firebase/backend')) => Promise<unknown>) => {
      if (!CONFIGURED) return;
      void import('../services/firebase/backend').then(fn).catch((err: unknown) => {
        const code = (err as { code?: string })?.code ?? '';
        // Sem conexão a escrita fica na fila do cache persistente e
        // sincroniza sozinha: não é erro para mostrar. Só permissão
        // (acionável) e falha inesperada viram aviso.
        if (code.includes('unavailable') || code.includes('network')) return;
        showToast(
          code.includes('permission-denied')
            ? 'O servidor recusou essa ação (permissão). Avisa o ZonaDub.'
            : 'Não deu para salvar agora. Tenta de novo.',
        );
      });
    },
    [showToast],
  );

  // Dados pessoais da conta anterior não vazam para a próxima/deslogado.
  const resetPersonalState = useCallback(() => {
    setTypingByUid({});
    setConversations([]);
    setNotifications([]);
    setFollowing(new Set());
    setFollowRequested(new Set());
    setJustFollowed(new Set());
    setJustFollowRequested(new Set());
    setBlocked(new Set());
    setHiddenFrom(new Set());
    setSavedPlaylistIds(new Set());
    setCustomSirens([]);
  }, []);

  // Sessão: o Firebase Auth restaura o login salvo no aparelho e só então
  // emite o primeiro estado. Até lá authStatus fica 'loading' e o App mostra
  // só a tela neutra — nunca "Continuar com Google" piscando para quem já
  // está logado, nem conta de exemplo no meio.
  useEffect(() => {
    if (!CONFIGURED) return;
    let unsubAuth: (() => void) | undefined;
    let unsubBackend: (() => void) | undefined;
    let cancelled = false;
    const clearSessionTimer = () => {
      if (sessionTimerRef.current) window.clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
    };
    // Sem resposta do auth (ex.: armazenamento do aparelho travado), cai na
    // tela de indisponível em vez de carregar para sempre; se o auth emitir
    // depois, o estado correto substitui o erro.
    clearSessionTimer();
    sessionTimerRef.current = window.setTimeout(() => {
      if (!authResolvedRef.current) setAuthStatus('error');
    }, 15000);
    void (async () => {
      // Auth e backend em paralelo: abertura não espera um baixar pra
      // começar o outro (chunks do Firebase são o peso da abertura).
      const [authMod, backendMod] = await Promise.all([
        import('../services/firebase/auth'),
        import('../services/firebase/backend'),
      ]);
      if (cancelled) return;
      unsubAuth = authMod.watchAuth(
        (user) => {
          const uid = user?.uid ?? null;
          const firstResolution = !authResolvedRef.current;
          authResolvedRef.current = true;
          clearSessionTimer();
          // Mesmo uid já assinado: nada muda (sem voltar para 'loading').
          if (!firstResolution && uid === subscribedUidRef.current) return;
          if (uid !== subscribedUidRef.current) {
            resetPersonalState();
            setDataReady(false);
          }
          subscribedUidRef.current = uid;
          meUidRef.current = uid;
          if (!uid) {
            localProfileRef.current = null;
            setMeUid(null);
            setAuthStatus('signed-out');
          } else {
            setMeUid(uid);
            if (localProfileRef.current?.uid === uid) {
              setAuthStatus('signed-in');
            } else {
              // Logado, mas o perfil ainda não foi confirmado pelo
              // snapshot de users: segue 'loading' para o perfil não
              // piscar a tela de deslogado. Se o snapshot demorar demais
              // (sem conexão), entra mesmo assim e os dados chegam depois.
              setAuthStatus('loading');
              sessionTimerRef.current = window.setTimeout(() => {
                if (meUidRef.current === uid) setAuthStatus('signed-in');
              }, 10000);
            }
          }
          unsubBackend?.();
          unsubBackend = backendMod.subscribeBackend(
            uid,
            (state) => {
              if (uid !== meUidRef.current) return; // emit de assinatura antiga
              setUsers(mergeBackendUsers(state.users, meUidRef.current, localProfileRef.current));
              setPosts(state.posts);
              setFlyers(state.flyers);
              setVenues(state.venues);
              setColetivos(state.coletivos);
              setOnlineUids((prev) =>
                prev.size === state.onlineUids.size &&
                [...state.onlineUids].every((uid) => prev.has(uid))
                  ? prev
                  : state.onlineUids,
              );
              setTypingByUid(state.typingByUid);
              setConversations((prev) => mergeBackendConversations(prev, state.conversations, uid));
              setNotifications(state.notifications);
              setFollowing(state.following);
              setFollowRequested(state.followRequested);
              setBlocked(state.blocked);
              setHiddenFrom(state.hiddenFrom);
              setPlaylists(state.playlists);
              setSavedPlaylistIds(state.savedPlaylistIds);
              setCustomSirens(state.customSirens);
              if (state.initialLoaded) setDataReady(true);
              if (uid && state.usersLoaded) {
                clearSessionTimer();
                setAuthStatus('signed-in');
              }
            },
            (msg) => showToast(msg),
          );
        },
        () => {
          if (cancelled) return;
          authResolvedRef.current = true;
          clearSessionTimer();
          setAuthStatus('error');
        },
      );
    })().catch(() => {
      if (cancelled) return;
      clearSessionTimer();
      setAuthStatus('error');
      showToast('Não deu para conectar ao servidor.');
    });
    return () => {
      cancelled = true;
      clearSessionTimer();
      // Remontagem (ex.: StrictMode) precisa re-assinar o backend.
      subscribedUidRef.current = undefined;
      unsubAuth?.();
      unsubBackend?.();
    };
  }, [showToast, resetPersonalState]);

  // Presença online enquanto logado com perfil criado.
  const hasProfile = Boolean(meUid && users[meUid]);
  useEffect(() => {
    if (!CONFIGURED || !meUid || !hasProfile) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import('../services/firebase/backend').then((m) => {
      if (!cancelled) stop = m.startPresence(meUid);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [meUid, hasProfile]);

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    setProfileUid(null);
    setColetivoId(null);
    setConversationId(null);
    setFocusPostId(null);
    window.scrollTo({ top: 0 });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      return next;
    });
  }, []);

  const updateMe = useCallback(
    (patch: Partial<UserProfile>) => {
      if (!meUid) return;
      setUsers((prev) => ({ ...prev, [meUid]: { ...prev[meUid], ...patch } }));
      backend((m) => m.updateProfileDoc(meUid, patch));
    },
    [meUid, backend],
  );

  const patchPost = useCallback((postId: string, patch: (p: Post) => Post) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? patch(p) : p)));
  }, []);

  const enterWithProfile = useCallback(
    (profile: UserProfile) => {
      if (!CONFIGURED) return;
      if (sessionTimerRef.current) window.clearTimeout(sessionTimerRef.current);
      sessionTimerRef.current = null;
      meUidRef.current = profile.uid;
      localProfileRef.current = profile;
      setJustFollowed(new Set());
      setJustFollowRequested(new Set());
      setUsers((prev) => ({ ...prev, [profile.uid]: profile }));
      setMeUid(profile.uid);
      setAuthStatus('signed-in');
      setTabState('profile');
      showToast(`Bem-vindo, ${profile.name.split(' ')[0]}!`);
    },
    [showToast],
  );

  const store = useMemo<AppStore>(
    () => ({
      tab,
      setTab,
      mixerPart,
      setMixerPart,
      openLibrary: () => {
        setMixerPart('biblioteca');
        setTab('mixer');
      },
      theme,
      toggleTheme,
      authStatus,
      dataReady,
      meUid,
      me,
      users,
      posts,
      flyers,
      venues,
      coletivos,
      onlineUids,
      typingByUid,
      conversations,
      notifications,
      unreadNotifications: notifications.filter((n) => !n.read).length,
      following,
      followRequested,
      justFollowed,
      justFollowRequested,
      blocked,
      hiddenFrom,
      locationSharing,
      setLocationSharing,
      toast,
      showToast,
      publishing,
      setPublishing,
      profileUid,
      openProfile: (uid) => {
        if (uid && meUid && uid !== meUid) {
          backend((m) => m.recordStatsEvent(meUid, 'profileVisit', { targetUid: uid }));
        }
        setProfileUid(uid);
        setColetivoId(null);
        setConversationId(null);
        if (uid) window.scrollTo({ top: 0 });
      },
      coletivoId,
      openColetivo: (id) => {
        setColetivoId(id);
        setConversationId(null);
        // Abrir um coletivo sempre leva para a aba Coletivos com o perfil
        // dele aberto (ex.: foto do coletivo fixado no perfil).
        if (id) {
          setProfileUid(null);
          setTabState('coletivos');
          window.scrollTo({ top: 0 });
        }
      },
      conversationId,
      openConversation: (id) => {
        setConversationId(id);
        if (id) {
          setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
          if (meUid) backend((m) => m.markConversationReadDoc(meUid, id));
        }
      },
      openChatWith: (uid) => {
        const existing = conversations.find((c) => c.otherUid === uid);
        const id = existing?.id ?? (meUid ? [meUid, uid].sort().join('_') : nextId('conv'));
        if (meUid && !existing) backend((m) => m.ensureConversation(meUid, uid));
        if (!existing) {
          setConversations((prev) => [
            {
              id,
              otherUid: uid,
              unread: 0,
              updatedAt: Date.now(),
              updatedLabel: 'agora',
              messages: [],
            },
            ...prev,
          ]);
        } else if (existing.unread > 0) {
          setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
        }
        if (meUid) backend((m) => m.markConversationReadDoc(meUid, id));
        setProfileUid(null);
        setColetivoId(null);
        setTabState('coletivos');
        setConversationId(id);
        window.scrollTo({ top: 0 });
      },
      focusVenueId,
      goToVenue: (venueId) => {
        setFocusVenueId(venueId);
        setTabState('map');
        setProfileUid(null);
        setColetivoId(null);
        setConversationId(null);
      },
      clearFocusVenue: () => setFocusVenueId(null),
      focusFlyer,
      goToFlyer: (flyer) => {
        if (meUid && flyer.authorUid) {
          backend((m) =>
            m.recordStatsEvent(meUid, 'flyerView', {
              targetUid: flyer.authorUid,
              flyerId: flyer.id,
            }),
          );
        }
        setFocusFlyer(flyer);
        setTabState('map');
        setProfileUid(null);
        setColetivoId(null);
        setConversationId(null);
      },
      clearFocusFlyer: () => setFocusFlyer(null),
      focusPostId,
      goToPost: (postId) => {
        const post = posts.find((p) => p.id === postId);
        if (!post) return;
        setProfileUid(null);
        setConversationId(null);
        if (post.coletivoId) {
          setTabState('coletivos');
          setColetivoId(post.coletivoId);
        } else {
          setTabState('home');
          setColetivoId(null);
        }
        setFocusPostId(postId);
      },
      clearFocusPost: () => setFocusPostId(null),
      notificationsOpen,
      setNotificationsOpen,
      createKind,
      createColetivoId,
      setCreateKind,
      composerDraft,
      setComposerDraft,
      sendTarget,
      setSendTarget,

      enterWithProfile,
      logout: () => {
        if (sessionTimerRef.current) window.clearTimeout(sessionTimerRef.current);
        sessionTimerRef.current = null;
        meUidRef.current = null;
        localProfileRef.current = null;
        resetPersonalState();
        setMeUid(null);
        setAuthStatus(CONFIGURED ? 'signed-out' : 'unconfigured');
        setTabState('profile');
        setProfileUid(null);
        if (CONFIGURED) {
          void import('../services/firebase/auth')
            .then((m) => m.signOutFirebase())
            .catch(() => showToast('Não deu para sair agora. Tenta de novo.'));
        }
      },
      updateMe,
      toggleLike: (postId) => {
        const target = posts.find((p) => p.id === postId);
        patchPost(postId, (p) => ({
          ...p,
          likedByMe: !p.likedByMe,
          likeCount: p.likeCount + (p.likedByMe ? -1 : 1),
        }));
        if (target && meUid && me) backend((m) => m.toggleLikeDoc(meUid, target, me.name));
      },
      toggleRepost: (postId) => {
        const target = posts.find((p) => p.id === postId);
        patchPost(postId, (p) => ({
          ...p,
          repostedByMe: !p.repostedByMe,
          repostCount: p.repostCount + (p.repostedByMe ? -1 : 1),
        }));
        if (target && meUid && me) backend((m) => m.toggleRepostDoc(meUid, target, me.name));
      },
      toggleSave: (postId) => {
        const target = posts.find((p) => p.id === postId);
        patchPost(postId, (p) => ({ ...p, savedByMe: !p.savedByMe }));
        if (target && meUid) backend((m) => m.toggleSaveDoc(meUid, target));
        if (target?.playlist) {
          const playlistId = target.playlist.id;
          // Garante a playlist na Biblioteca mesmo se veio só como snapshot do post.
          setPlaylists((prev) =>
            prev.some((pl) => pl.id === playlistId) ? prev : [target.playlist!, ...prev],
          );
          setSavedPlaylistIds((prev) => {
            const next = new Set(prev);
            if (target.savedByMe) next.delete(playlistId);
            else next.add(playlistId);
            return next;
          });
          if (meUid) backend((m) => m.setSavedPlaylist(meUid, playlistId, !target.savedByMe));
        }
        showToast(
          target?.savedByMe
            ? 'Removido dos salvos'
            : target?.playlist
              ? 'Playlist salva na Biblioteca do Mixer'
              : target?.tune
                ? 'Tune salva na biblioteca do Mixer e nos Salvos'
                : 'Post salvo no seu perfil',
        );
      },
      addComment: (postId, text) => {
        if (!meUid || !text.trim()) return;
        patchPost(postId, (p) => ({
          ...p,
          comments: [...p.comments, { id: nextId('comment'), authorUid: meUid, text: text.trim() }],
        }));
        const target = posts.find((p) => p.id === postId);
        if (target && me) backend((m) => m.addCommentDoc(meUid, target, text.trim(), me.name));
      },
      addPost: (post) => {
        if (!claimSubmit(post.id)) return;
        setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
        backend((m) => m.createPostDoc(post));
      },
      deletePost: (postId) => {
        const target = posts.find((p) => p.id === postId);
        if (!target || !meUid || target.authorUid !== meUid) return;
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        setUsers((prev) =>
          prev[meUid]
            ? {
                ...prev,
                [meUid]: { ...prev[meUid], postsCount: Math.max(0, prev[meUid].postsCount - 1) },
              }
            : prev,
        );
        backend((m) => m.deletePostDoc(meUid, target));
        showToast('Publicação excluída');
      },
      editPost: (postId, patch) => {
        const target = posts.find((p) => p.id === postId);
        if (!target || !meUid || target.authorUid !== meUid) return;
        const tune = target.tune
          ? {
              ...target.tune,
              ...(patch.tuneCoverUrl ? { coverUrl: patch.tuneCoverUrl } : {}),
              ...(patch.tuneTitle ? { title: patch.tuneTitle } : {}),
              ...(patch.tuneVertente !== undefined ? { vertente: patch.tuneVertente } : {}),
            }
          : target.tune;
        patchPost(postId, (p) => ({ ...p, text: patch.text, tune }));
        backend((m) => m.updatePostDoc(postId, { text: patch.text, tune }));
      },
      addFlyer: (flyer) => {
        if (!claimSubmit(flyer.id)) return;
        setFlyers((prev) => (prev.some((f) => f.id === flyer.id) ? prev : [flyer, ...prev]));
        if (meUid) backend((m) => m.createFlyerDoc(flyer, meUid));
      },
      addColetivo: (coletivo) => {
        // Cada conta só pode criar um coletivo.
        if (coletivo.ownerUid && coletivos.some((c) => c.ownerUid === coletivo.ownerUid)) {
          showToast('Você já tem um coletivo');
          return;
        }
        if (!claimSubmit(coletivo.id)) return;
        setColetivos((prev) =>
          prev.some((c) => c.id === coletivo.id) ? prev : [coletivo, ...prev],
        );
        backend((m) => m.createColetivoDoc(coletivo));
      },
      toggleJoinColetivo: (id) => {
        const target = coletivos.find((c) => c.id === id);
        if (!target || !meUid || !me) return;
        if (target.joinedByMe) return; // sair é nas configurações do coletivo
        if (target.isPrivate) {
          // Privado: alterna solicitação de entrada, não entra direto.
          const request = !target.requestedByMe;
          setColetivos((prev) =>
            prev.map((c) =>
              c.id === id
                ? {
                    ...c,
                    requestedByMe: request,
                    joinRequestUids: request
                      ? [...new Set([...(c.joinRequestUids ?? []), meUid])]
                      : (c.joinRequestUids ?? []).filter((uid) => uid !== meUid),
                  }
                : c,
            ),
          );
          backend((m) => m.setColetivoJoinRequest(meUid, target, request, me.name));
          showToast(request ? 'Solicitação enviada' : 'Solicitação cancelada');
          return;
        }
        setColetivos((prev) =>
          prev.map((c) =>
            c.id === id
              ? { ...c, joinedByMe: true, memberUids: [...new Set([...c.memberUids, meUid])] }
              : c,
          ),
        );
        backend((m) => m.setColetivoMembership(meUid, target, true, me.name));
      },
      updateColetivo: (id, patch) => {
        setColetivos((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
        backend((m) => m.updateColetivoDoc(id, patch));
      },
      decideJoinRequest: (id, requesterUid, approve) => {
        const target = coletivos.find((c) => c.id === id);
        if (!target || !meUid) return;
        setColetivos((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                  ...c,
                  joinRequestUids: (c.joinRequestUids ?? []).filter((uid) => uid !== requesterUid),
                  memberUids: approve
                    ? [...new Set([...c.memberUids, requesterUid])]
                    : c.memberUids,
                }
              : c,
          ),
        );
        backend((m) => m.decideColetivoJoinRequest(meUid, target, requesterUid, approve));
        showToast(approve ? 'Solicitação aprovada' : 'Solicitação recusada');
      },
      expelColetivoMember: (id, targetUid) => {
        const target = coletivos.find((c) => c.id === id);
        if (!target || !meUid) return;
        setColetivos((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            const customRoles = { ...(c.customRoles ?? {}) };
            delete customRoles[targetUid];
            return {
              ...c,
              memberUids: c.memberUids.filter((uid) => uid !== targetUid),
              adminUids: (c.adminUids ?? []).filter((uid) => uid !== targetUid),
              joinRequestUids: (c.joinRequestUids ?? []).filter((uid) => uid !== targetUid),
              customRoles,
            };
          }),
        );
        backend((m) => m.expelColetivoMember(meUid, target, targetUid));
        showToast('Membro removido do coletivo');
      },
      setColetivoAdmin: (id, targetUid, admin) => {
        setColetivos((prev) =>
          prev.map((c) =>
            c.id === id
              ? {
                  ...c,
                  adminUids: admin
                    ? [...new Set([...(c.adminUids ?? []), targetUid])]
                    : (c.adminUids ?? []).filter((uid) => uid !== targetUid),
                }
              : c,
          ),
        );
        backend((m) => m.setColetivoAdmin(id, targetUid, admin));
        showToast(admin ? 'Agora é administrador' : 'Cargo de administrador removido');
      },
      setColetivoCustomRole: (id, targetUid, role) => {
        setColetivos((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            const customRoles = { ...(c.customRoles ?? {}) };
            if (role?.trim()) customRoles[targetUid] = role.trim().slice(0, 30);
            else delete customRoles[targetUid];
            return { ...c, customRoles };
          }),
        );
        backend((m) => m.setColetivoCustomRole(id, targetUid, role));
        showToast(role?.trim() ? 'Cargo definido' : 'Cargo removido');
      },
      leaveColetivo: (id) => {
        const target = coletivos.find((c) => c.id === id);
        if (!target || !meUid || !me) return;
        if (target.ownerUid === meUid) {
          showToast('Você criou o coletivo: para sair, exclua ou transfira o grupo');
          return;
        }
        setColetivos((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            const customRoles = { ...(c.customRoles ?? {}) };
            delete customRoles[meUid];
            return {
              ...c,
              joinedByMe: false,
              memberUids: c.memberUids.filter((uid) => uid !== meUid),
              adminUids: (c.adminUids ?? []).filter((uid) => uid !== meUid),
              joinRequestUids: (c.joinRequestUids ?? []).filter((uid) => uid !== meUid),
              customRoles,
            };
          }),
        );
        backend((m) => m.setColetivoMembership(meUid, target, false, me.name));
        showToast(`Você saiu do coletivo ${target.name}`);
      },
      addVenue: (venue) => {
        setVenues((prev) => [venue, ...prev]);
        if (meUid) backend((m) => m.createVenueDoc(venue, meUid));
      },
      toggleFavoriteVenue: (venueId) => {
        if (!meUid || !me) {
          showToast('Entre na sua conta para favoritar locais');
          return;
        }
        const venue = venues.find((v) => v.id === venueId);
        const current = me.favoriteVenueIds ?? [];
        const isFavorite = current.includes(venueId);
        updateMe({
          favoriteVenueIds: isFavorite
            ? current.filter((id) => id !== venueId)
            : [...current, venueId],
          // O mini mapa vem desativado; favoritar o primeiro local ativa a
          // opção sozinho para o lugar salvo aparecer no mapa pessoal.
          ...(!isFavorite && current.length === 0 ? { showFavoriteMap: true } : {}),
        });
        showToast(
          isFavorite
            ? `${venue?.name ?? 'Local'} saiu dos seus favoritos`
            : `${venue?.name ?? 'Local'} salvo nos seus favoritos ⭐`,
        );
      },
      sendPostToPerson: (postId, uid) => {
        if (!meUid) return;
        const message = {
          id: nextId('msg'),
          senderUid: meUid,
          postId,
          timeLabel: 'agora',
          createdMs: Date.now(),
        };
        setConversations((prev) => appendMessageToPerson(prev, uid, message, () => nextId('conv')));
        if (me) backend((m) => m.sendMessageDoc(meUid, uid, { postId }, me.name));
        showToast(`Post enviado para @${users[uid]?.username ?? ''}`);
      },
      sendPostToColetivo: (postId, targetColetivoId) => {
        const original = posts.find((p) => p.id === postId);
        if (!original || !meUid) return;
        // Um id só (otimista = servidor): chave de idempotência.
        const sentPost: Post = {
          ...original,
          id: nextId('post'),
          authorUid: meUid,
          coletivoId: targetColetivoId,
          createdLabel: 'agora',
          sentToColetivo: true,
          comments: [],
          likeCount: 0,
          likedByMe: false,
          repostCount: 0,
          repostedByMe: false,
          savedByMe: false,
        };
        if (!claimSubmit(sentPost.id)) return;
        setPosts((prev) => [sentPost, ...prev]);
        backend((m) => m.createPostDoc(sentPost));
        showToast('Post enviado para o coletivo');
      },
      sendFlyerToPerson: (flyerId, uid) => {
        const flyer = flyers.find((f) => f.id === flyerId);
        if (!meUid || !flyer) return;
        const message = {
          id: nextId('msg'),
          senderUid: meUid,
          flyer,
          timeLabel: 'agora',
          createdMs: Date.now(),
        };
        setConversations((prev) => appendMessageToPerson(prev, uid, message, () => nextId('conv')));
        if (me) backend((m) => m.sendMessageDoc(meUid, uid, { flyer }, me.name));
        showToast(`Flyer enviado para @${users[uid]?.username ?? ''}`);
      },
      sendFlyerToColetivo: (flyerId, targetColetivoId) => {
        const flyer = flyers.find((f) => f.id === flyerId);
        if (!flyer || !meUid) return;
        const sentPost: Post = {
          id: nextId('post'),
          authorUid: meUid,
          kind: 'flyer',
          text: '',
          flyer,
          coletivoId: targetColetivoId,
          createdLabel: 'agora',
          likeCount: 0,
          likedByMe: false,
          repostCount: 0,
          repostedByMe: false,
          savedByMe: false,
          comments: [],
          sentToColetivo: true,
        };
        if (!claimSubmit(sentPost.id)) return;
        setPosts((prev) => [sentPost, ...prev]);
        backend((m) => m.createPostDoc(sentPost));
        showToast('Flyer enviado para o coletivo');
      },
      playlists,
      savedPlaylistIds,
      playlistTune,
      setPlaylistTune,
      createPlaylist: (name, coverUrl, tune) => {
        if (!meUid || !name.trim()) return;
        const playlist: Playlist = {
          id: nextId('playlist'),
          name: name.trim(),
          ownerUid: meUid,
          coverUrl,
          tunes: tune ? [tune] : [],
        };
        setPlaylists((prev) => [playlist, ...prev]);
        backend((m) => m.savePlaylistDoc(playlist));
        showToast(
          tune
            ? `Playlist “${playlist.name}” criada com “${tune.title}”`
            : `Playlist “${playlist.name}” criada`,
        );
      },
      addTuneToPlaylist: (playlistId, tune) => {
        const target = playlists.find((pl) => pl.id === playlistId);
        if (!target) return;
        if (target.tunes.some((t) => t.id === tune.id)) {
          showToast(`“${tune.title}” já está em “${target.name}”`);
          return;
        }
        setPlaylists((prev) =>
          prev.map((pl) => (pl.id === playlistId ? { ...pl, tunes: [...pl.tunes, tune] } : pl)),
        );
        backend((m) => m.savePlaylistDoc({ ...target, tunes: [...target.tunes, tune] }));
        showToast(`“${tune.title}” adicionada a “${target.name}”`);
      },
      removeTuneFromPlaylist: (playlistId, tuneId) => {
        const target = playlists.find((pl) => pl.id === playlistId);
        setPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId ? { ...pl, tunes: pl.tunes.filter((t) => t.id !== tuneId) } : pl,
          ),
        );
        if (target) {
          backend((m) =>
            m.savePlaylistDoc({ ...target, tunes: target.tunes.filter((t) => t.id !== tuneId) }),
          );
        }
      },
      deletePlaylist: (playlistId) => {
        setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
        setSavedPlaylistIds((prev) => {
          const next = new Set(prev);
          next.delete(playlistId);
          return next;
        });
        backend((m) => m.deletePlaylistDoc(playlistId));
        showToast('Playlist excluída');
      },
      toggleSavePlaylist: (playlistId) => {
        const wasSaved = savedPlaylistIds.has(playlistId);
        setSavedPlaylistIds((prev) => {
          const next = new Set(prev);
          if (next.has(playlistId)) next.delete(playlistId);
          else next.add(playlistId);
          return next;
        });
        setPosts((prev) =>
          prev.map((p) => (p.playlist?.id === playlistId ? { ...p, savedByMe: !wasSaved } : p)),
        );
        if (meUid) backend((m) => m.setSavedPlaylist(meUid, playlistId, !wasSaved));
        showToast(wasSaved ? 'Playlist removida da Biblioteca' : 'Playlist salva na Biblioteca');
      },
      publishPlaylistToFeed: (playlistId) => {
        const playlist = playlists.find((pl) => pl.id === playlistId);
        if (!playlist || !meUid) return;
        const post: Post = {
          id: nextId('post'),
          authorUid: meUid,
          kind: 'playlist',
          text: '',
          playlist,
          createdLabel: 'agora',
          likeCount: 0,
          likedByMe: false,
          repostCount: 0,
          repostedByMe: false,
          savedByMe: false,
          comments: [],
        };
        if (!claimSubmit(post.id)) return;
        setPosts((prev) => [post, ...prev]);
        backend((m) => m.createPostDoc(post));
        showToast(`Playlist “${playlist.name}” publicada no feed`);
      },
      sendPlaylistToPerson: (playlistId, uid) => {
        const playlist = playlists.find((pl) => pl.id === playlistId);
        if (!meUid || !playlist) return;
        const message = {
          id: nextId('msg'),
          senderUid: meUid,
          playlist,
          timeLabel: 'agora',
          createdMs: Date.now(),
        };
        setConversations((prev) => appendMessageToPerson(prev, uid, message, () => nextId('conv')));
        if (me) backend((m) => m.sendMessageDoc(meUid, uid, { playlist }, me.name));
        showToast(`Playlist enviada para @${users[uid]?.username ?? ''}`);
      },
      sendPlaylistToColetivo: (playlistId, targetColetivoId) => {
        const playlist = playlists.find((pl) => pl.id === playlistId);
        if (!playlist || !meUid) return;
        const post: Post = {
          id: nextId('post'),
          authorUid: meUid,
          kind: 'playlist',
          text: '',
          playlist,
          coletivoId: targetColetivoId,
          createdLabel: 'agora',
          likeCount: 0,
          likedByMe: false,
          repostCount: 0,
          repostedByMe: false,
          savedByMe: false,
          comments: [],
          sentToColetivo: true,
        };
        if (!claimSubmit(post.id)) return;
        setPosts((prev) => [post, ...prev]);
        backend((m) => m.createPostDoc(post));
        showToast('Playlist enviada para o coletivo');
      },
      sendChatMessage: (convId, text, replyTo) => {
        if (!meUid || !text.trim()) return;
        setConversations((prev) =>
          appendMessageToConversation(prev, convId, {
            id: nextId('msg'),
            senderUid: meUid,
            text: text.trim(),
            ...(replyTo ? { replyTo } : {}),
            timeLabel: 'agora',
            createdMs: Date.now(),
          }),
        );
        const conv = conversations.find((c) => c.id === convId);
        if (conv && me) {
          backend((m) =>
            m.sendMessageDoc(
              meUid,
              conv.otherUid,
              { text: text.trim(), ...(replyTo ? { replyTo } : {}) },
              me.name,
            ),
          );
        }
      },
      setTyping: (convId) => {
        if (meUid) backend((m) => m.setTypingDoc(meUid, convId));
      },
      togglePinConversation: (id) => {
        if (!meUid || !me) return;
        const current = me.pinnedConversationIds ?? [];
        const pinned = !current.includes(id);
        const next = pinned ? [id, ...current] : current.filter((x) => x !== id);
        updateMe({ pinnedConversationIds: next });
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned } : c)));
        showToast(pinned ? 'Conversa fixada no topo' : 'Conversa desafixada');
      },
      deleteConversation: (id) => {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (conversationId === id) setConversationId(null);
        if (meUid) backend((m) => m.deleteConversationDoc(meUid, id));
        showToast('Conversa excluída');
      },
      deleteChatMessage: (convId, messageId) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id !== convId
              ? c
              : {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId
                      ? {
                          id: m.id,
                          senderUid: m.senderUid,
                          deleted: true,
                          timeLabel: m.timeLabel,
                          createdMs: m.createdMs,
                        }
                      : m,
                  ),
                },
          ),
        );
        backend((m) => m.deleteMessageDoc(convId, messageId));
        showToast('Mensagem excluída');
      },
      togglePinColetivo: (id) => {
        if (!meUid || !me) return;
        const current = me.pinnedColetivoIds ?? [];
        const pinned = !current.includes(id);
        updateMe({
          pinnedColetivoIds: pinned ? [id, ...current] : current.filter((x) => x !== id),
        });
        showToast(pinned ? 'Coletivo fixado no topo' : 'Coletivo desafixado');
      },
      markConversationRead: (id) => {
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
        if (meUid) backend((m) => m.markConversationReadDoc(meUid, id));
      },
      toggleFollow: (uid) => {
        const target = users[uid];
        if (target?.isPrivate && !following.has(uid)) {
          const cancelling = followRequested.has(uid);
          setFollowRequested((prev) => {
            const next = new Set(prev);
            if (cancelling) next.delete(uid);
            else next.add(uid);
            return next;
          });
          setJustFollowRequested((prev) => {
            const next = new Set(prev);
            if (cancelling) next.delete(uid);
            else next.add(uid);
            return next;
          });
          if (meUid && me) backend((m) => m.setFollowRequest(meUid, uid, !cancelling, me.name));
          return;
        }
        const unfollowing = following.has(uid);
        setFollowing((prev) => {
          const next = new Set(prev);
          if (unfollowing) next.delete(uid);
          else next.add(uid);
          return next;
        });
        setJustFollowed((prev) => {
          const next = new Set(prev);
          if (unfollowing) next.delete(uid);
          else next.add(uid);
          return next;
        });
        if (meUid && me) backend((m) => m.setFollowing(meUid, uid, !unfollowing, me.name));
      },
      toggleBlock: (uid) => {
        const on = !blocked.has(uid);
        setBlocked((prev) => {
          const next = new Set(prev);
          if (next.has(uid)) next.delete(uid);
          else next.add(uid);
          return next;
        });
        if (meUid) backend((m) => m.setRelation(meUid, 'blocked', uid, on));
      },
      toggleHiddenFrom: (uid) => {
        const on = !hiddenFrom.has(uid);
        setHiddenFrom((prev) => {
          const next = new Set(prev);
          if (next.has(uid)) next.delete(uid);
          else next.add(uid);
          return next;
        });
        if (meUid) backend((m) => m.setRelation(meUid, 'hiddenFrom', uid, on));
      },
      earnCredits: (amount) => {
        if (!meUid) return;
        setUsers((prev) => ({
          ...prev,
          [meUid]: { ...prev[meUid], credits: prev[meUid].credits + amount },
        }));
        // Saldo persiste com delta fixo validado nas regras do Firestore.
        backend((m) => m.adjustCredits(meUid, 10));
      },
      spendCredits: (amount) => {
        if (!me || !meUid || me.credits < amount) return false;
        setUsers((prev) => ({
          ...prev,
          [meUid]: { ...prev[meUid], credits: prev[meUid].credits - amount },
        }));
        backend((m) => m.adjustCredits(meUid, -10));
        return true;
      },
      markNotificationsRead: () => {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        if (meUid) backend((m) => m.markAllNotificationsRead(meUid));
      },
      customSirens,
      addCustomSiren: (siren) => {
        setCustomSirens((prev) => [siren, ...prev.filter((x) => x.id !== siren.id)]);
        if (meUid) backend((m) => m.saveCustomSiren(meUid, siren));
      },
      removeCustomSiren: (id) => {
        setCustomSirens((prev) => prev.filter((x) => x.id !== id));
        if (meUid) backend((m) => m.deleteCustomSiren(meUid, id));
      },
      importCustomSound: (file, name, kind) => {
        const label = kind === 'sample' ? 'sample' : 'sirene';
        void (async () => {
          setPublishing({ label: `Enviando ${label}`, percent: 0 });
          try {
            const [{ decodeSirenFile }, { uploadOrDataUrl }] = await Promise.all([
              import('../lib/mixerAudio'),
              import('../lib/upload'),
            ]);
            try {
              await decodeSirenFile(file);
            } catch {
              showToast('Não consegui ler esse áudio. Tenta outro arquivo.');
              return;
            }
            const audioUrl = await uploadOrDataUrl(meUid, 'tunes', file, false, (percent, stage) =>
              setPublishing({
                label: stage === 'compress' ? 'Comprimindo pra ficar leve' : `Enviando ${label}`,
                percent,
              }),
            );
            const siren = { id: nextId(kind), name, audioUrl, kind };
            setCustomSirens((prev) => [siren, ...prev.filter((x) => x.id !== siren.id)]);
            if (meUid) backend((m) => m.saveCustomSiren(meUid, siren));
            showToast(`${kind === 'sample' ? 'Sample' : 'Sirene'} “${name}” adicionado!`);
          } catch (error) {
            showToast(error instanceof Error ? error.message : `Não consegui enviar o ${label}.`);
          } finally {
            setPublishing(null);
          }
        })();
      },
      savedTunes: posts.filter((p) => p.tune && p.savedByMe).map((p) => p.tune!),
      likedTunes: posts.filter((p) => p.tune && p.likedByMe).map((p) => p.tune!),
      // "Para você": TODA tune postada entra (própria, salva ou de outra
      // pessoa), por engajamento (curtidas + reposts + comentários).
      recommendedTunes: [
        ...new Map(
          posts
            .filter((p) => p.tune)
            .sort(
              (a, b) =>
                b.likeCount +
                b.repostCount * 2 +
                b.comments.length * 3 -
                (a.likeCount + a.repostCount * 2 + a.comments.length * 3),
            )
            .map((p) => [p.tune!.id, p.tune!] as const),
        ).values(),
      ],
      registerVideoView: (postId) => {
        const target = posts.find((p) => p.id === postId);
        if (!target || target.kind !== 'video') return;
        if (meUid && target.authorUid === meUid) return; // dono não infla as próprias views
        if (viewedVideoIds.current.has(postId)) return; // 1x por sessão
        viewedVideoIds.current.add(postId);
        patchPost(postId, (p) => ({ ...p, viewCount: (p.viewCount ?? 0) + 1 }));
        backend((m) => m.registerViewDoc(postId));
      },
      toggleHideLikes: (postId) => {
        const target = posts.find((p) => p.id === postId);
        patchPost(postId, (p) => ({ ...p, hideLikes: !p.hideLikes }));
        backend((m) => m.setPostHideFlag(postId, 'hideLikes', !target?.hideLikes));
      },
      toggleHideViews: (postId) => {
        const target = posts.find((p) => p.id === postId);
        patchPost(postId, (p) => ({ ...p, hideViews: !p.hideViews }));
        backend((m) => m.setPostHideFlag(postId, 'hideViews', !target?.hideViews));
      },
    }),
    [
      tab,
      setTab,
      mixerPart,
      theme,
      toggleTheme,
      authStatus,
      dataReady,
      me,
      users,
      posts,
      flyers,
      venues,
      coletivos,
      onlineUids,
      typingByUid,
      conversations,
      notifications,
      following,
      followRequested,
      justFollowed,
      justFollowRequested,
      blocked,
      hiddenFrom,
      locationSharing,
      toast,
      showToast,
      publishing,
      setPublishing,
      profileUid,
      coletivoId,
      conversationId,
      focusVenueId,
      focusFlyer,
      focusPostId,
      notificationsOpen,
      createKind,
      createColetivoId,
      composerDraft,
      sendTarget,
      playlists,
      savedPlaylistIds,
      playlistTune,
      meUid,
      updateMe,
      patchPost,
      backend,
      customSirens,
      enterWithProfile,
      resetPersonalState,
    ],
  );

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useApp(): AppStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useApp precisa estar dentro de <AppProvider>');
  return store;
}
