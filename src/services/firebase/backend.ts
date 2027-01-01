import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import type {
  AppNotification,
  Coletivo,
  Conversation,
  Flyer,
  NotificationKind,
  Playlist,
  Post,
  UserProfile,
  Venue,
} from '../../types';

/**
 * Backend real (Firestore em tempo real). Sem Firebase configurado o app
 * mostra tela de indisponível e este módulo nem é baixado (import dinâmico).
 *
 * Modelo (regras em firestore.rules):
 * - users/{uid} perfil + subcoleções following/followers/followRequests/likes/
 *   reposts/saves/savedPlaylists/blocked/hiddenFrom/customSirens/
 *   notifications/meta
 * - posts/{id} + comments/{id}; coletivos/{id}; conversations/{id}+messages/{id}
 * - flyers, venues, playlists, presence, statsEvents
 * Contadores (likeCount etc.) são denormalizados e ajustados com increment();
 * as regras só aceitam +/-1 de terceiros.
 */

export interface CustomSiren {
  id: string;
  name: string;
  audioUrl: string;
  /** 'siren' (padrão, registros antigos) ou 'sample' importado. */
  kind?: 'siren' | 'sample';
}

export interface BackendState {
  /** True após o primeiro snapshot de users: o perfil da sessão já é conhecido. */
  usersLoaded: boolean;
  /**
   * True após os primeiros snapshots de tudo que a primeira tela usa
   * (users, posts, coletivos, flyers e, logado, following/solicitações/
   * likes/reposts/salvos/bloqueios): revelar o sistema só depois disso
   * evita piscar "Seguir" de quem já segue e estados intermediários.
   */
  initialLoaded: boolean;
  users: Record<string, UserProfile>;
  posts: Post[];
  flyers: Flyer[];
  venues: Venue[];
  coletivos: Coletivo[];
  /** Uids com presença online agora (bolinha verde nas fotos). */
  onlineUids: Set<string>;
  /** Quem está digitando agora: uid -> conversa + epoch do último sinal. */
  typingByUid: Record<string, { conversationId: string; atMs: number }>;
  conversations: Conversation[];
  notifications: AppNotification[];
  following: Set<string>;
  followRequested: Set<string>;
  blocked: Set<string>;
  hiddenFrom: Set<string>;
  playlists: Playlist[];
  savedPlaylistIds: Set<string>;
  customSirens: CustomSiren[];
}

function requireDb() {
  if (!db) throw new Error('Firebase não configurado.');
  return db;
}

/**
 * Escrita secundária (contador denormalizado, notificação): nunca derruba
 * a ação principal. Antes tudo ia num batch atômico — se a regra recusasse
 * o contador, seguir/curtir/comentar/postar inteiro era recusado junto e
 * a ação "não funcionava" (otimista revertia no snapshot).
 */
async function bestEffort(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch {
    /* contador/notificação é secundário; a ação principal já gravou */
  }
}

/** Firestore rejeita undefined: remove recursivamente antes de gravar. */
export function sanitize<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => sanitize(v)) as T;
  // Só objetos planos são recursados: sentinelas do Firestore
  // (serverTimestamp/increment/arrayUnion) e Date passam intactos —
  // recursar neles destruía o valor e a escrita ia errada/recusada.
  if (
    value &&
    typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = sanitize(v);
    }
    return out as T;
  }
  return value;
}

export function timeLabelFromMillis(ms: number | undefined): string {
  if (!ms) return 'agora';
  const diff = Date.now() - ms;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `há ${days}d`;
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function millis(data: DocumentData, field = 'createdAt'): number | undefined {
  const v = data[field] as { toMillis?: () => number } | number | undefined;
  if (typeof v === 'number') return v;
  return v?.toMillis?.();
}

export function conversationIdFor(a: string, b: string): string {
  return [a, b].sort().join('_');
}

/* ---------------- assinaturas em tempo real ---------------- */

export function subscribeBackend(
  meUid: string | null,
  onState: (state: BackendState) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const firestore = requireDb();
  const unsubs: Unsubscribe[] = [];
  // Erro de listener não vira toast na hora: transitório (rede/VPN,
  // cache persistente sincronizando) se resolve sozinho e o Firestore
  // re-tenta. Só avisa uma vez, se nenhum snapshot tiver chegado em 10s
  // (aí sim é problema real de conexão), sem spam a cada listener.
  let anySnapshot = false;
  let errorReported = false;
  let errorTimer: number | undefined;
  const fail = () => {
    if (anySnapshot || errorReported || errorTimer) return;
    errorTimer = window.setTimeout(() => {
      if (!anySnapshot && !errorReported) {
        errorReported = true;
        onError('Sem conexão com o servidor. Confira sua internet.');
      }
    }, 10000);
  };

  const state: BackendState = {
    usersLoaded: false,
    initialLoaded: false,
    users: {},
    posts: [],
    flyers: [],
    venues: [],
    coletivos: [],
    onlineUids: new Set(),
    typingByUid: {},
    conversations: [],
    notifications: [],
    following: new Set(),
    followRequested: new Set(),
    blocked: new Set(),
    hiddenFrom: new Set(),
    playlists: [],
    savedPlaylistIds: new Set(),
    customSirens: [],
  };
  let rawPosts: (Omit<Post, 'comments' | 'likedByMe' | 'repostedByMe' | 'savedByMe'> & {
    createdMs?: number;
  })[] = [];
  let commentsByPost = new Map<string, Post['comments']>();
  let myLikes = new Set<string>();
  let myReposts = new Set<string>();
  let mySaves = new Set<string>();
  let rawColetivos: Omit<Coletivo, 'onlineUids' | 'joinedByMe' | 'requestedByMe'>[] = [];
  let onlineUids = new Set<string>();
  let typingByUid: BackendState['typingByUid'] = {};
  let rawConversations: {
    id: string;
    otherUid: string;
    updatedAt: number;
    lastReadMs: number;
    otherLastReadMs: number;
    deletedAtMs: number;
  }[] = [];
  const messagesByConv = new Map<string, Conversation['messages']>();
  const messageUnsubs = new Map<string, Unsubscribe>();

  const loadedKeys = new Set<string>();
  const requiredKeys = meUid
    ? [
        'users',
        'posts',
        'coletivos',
        'flyers',
        'following',
        'followRequested',
        'likes',
        'reposts',
        'saves',
        'blocked',
        'hiddenFrom',
      ]
    : ['users', 'posts', 'coletivos', 'flyers'];

  // Não-essenciais para a primeira tela (playlists, presença, notificações,
  // sirenes importadas, conversas) só assinam depois que o essencial
  // carregou (ou em 1,5s, o que vier primeiro): abertura mais leve sem
  // piscar estado errado do que a Home mostra.
  let cancelled = false;
  let deferredDone = false;
  const deferred: (() => void)[] = [];
  const runDeferred = () => {
    if (deferredDone || cancelled) return;
    deferredDone = true;
    deferred.splice(0).forEach((fn) => fn());
  };
  const deferTimer = window.setTimeout(runDeferred, 1500);
  const defer = (fn: () => void) => {
    if (deferredDone) fn();
    else deferred.push(fn);
  };

  const emitNow = () => {
    state.initialLoaded = requiredKeys.every((k) => loadedKeys.has(k));
    if (state.initialLoaded) runDeferred();
    state.posts = rawPosts
      .map((p) => ({
        ...p,
        comments: commentsByPost.get(p.id) ?? [],
        likedByMe: myLikes.has(p.id),
        repostedByMe: myReposts.has(p.id),
        savedByMe: mySaves.has(p.id),
      }))
      .filter((p) => {
        // Perfil privado: post do feed só para quem segue (regras não filtram
        // leitura pública sem custo; a privacidade é aplicada aqui no cliente).
        // Coletivo privado: post só para membros (vale feed e busca).
        if (p.coletivoId) {
          const coletivo = rawColetivos.find((c) => c.id === p.coletivoId);
          if (coletivo?.isPrivate && !(meUid && coletivo.memberUids.includes(meUid))) return false;
          return true;
        }
        const author = state.users[p.authorUid];
        if (!author?.isPrivate) return true;
        return p.authorUid === meUid || state.following.has(p.authorUid);
      });
    state.onlineUids = new Set(onlineUids);
    state.typingByUid = typingByUid;
    state.coletivos = rawColetivos.map((c) => ({
      ...c,
      onlineUids: c.memberUids.filter((uid) => onlineUids.has(uid)),
      joinedByMe: meUid ? c.memberUids.includes(meUid) : false,
      requestedByMe: meUid ? (c.joinRequestUids ?? []).includes(meUid) : false,
    }));
    const pinnedConvIds = new Set(
      meUid ? (state.users[meUid]?.pinnedConversationIds ?? []) : [],
    );
    state.conversations = rawConversations
      // Conversa excluída por mim some até chegar mensagem nova depois
      // da exclusão (aí ela volta, igual Instagram).
      .filter((c) => !(c.deletedAtMs > 0 && c.deletedAtMs >= c.updatedAt))
      .map((c) => {
        const messages = messagesByConv.get(c.id) ?? [];
        return {
          id: c.id,
          otherUid: c.otherUid,
          unread: messages.filter(
            (m) => m.senderUid !== meUid && (m as { createdMs?: number }).createdMs! > c.lastReadMs,
          ).length,
          updatedAt: c.updatedAt,
          updatedLabel: timeLabelFromMillis(c.updatedAt),
          messages,
          otherLastReadMs: c.otherLastReadMs,
          pinned: pinnedConvIds.has(c.id),
        };
      })
      .sort(
        (a, b) =>
          Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt,
      );
    onState({ ...state });
  };
  // Snapshots chegam em rajada na abertura: junta tudo num emit só por
  // microtask em vez de re-renderizar o app a cada listener.
  let emitScheduled = false;
  const emit = () => {
    if (emitScheduled) return;
    emitScheduled = true;
    queueMicrotask(() => {
      emitScheduled = false;
      if (!cancelled) emitNow();
    });
  };

  const watch = (
    q: Parameters<typeof onSnapshot>[0],
    handler: (snap: { docs: { id: string; data: () => DocumentData }[] }) => void,
    key?: string,
  ) => {
    unsubs.push(
      onSnapshot(
        q as never,
        (snap: { docs: { id: string; data: () => DocumentData }[] }) => {
          anySnapshot = true;
          if (key) loadedKeys.add(key);
          handler(snap);
          emit();
        },
        fail,
      ),
    );
  };

  const watchLater: typeof watch = (q, handler, key) => defer(() => watch(q, handler, key));

  watch(
    collection(firestore, 'users'),
    (snap) => {
      state.usersLoaded = true;
      state.users = Object.fromEntries(
        snap.docs.map((d) => [d.id, { uid: d.id, ...(d.data() as Omit<UserProfile, 'uid'>) }]),
      );
    },
    'users',
  );
  watch(
    query(collection(firestore, 'posts'), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => {
      rawPosts = snap.docs.map((d) => {
        const data = d.data();
        const createdMs = millis(data);
        return {
          ...(data as Omit<Post, 'id' | 'comments' | 'likedByMe' | 'repostedByMe' | 'savedByMe'>),
          id: d.id,
          createdMs,
          createdLabel: timeLabelFromMillis(createdMs),
        };
      });
    },
    'posts',
  );
  watch(query(collectionGroup(firestore, 'comments'), orderBy('createdAt', 'asc')), (snap) => {
    commentsByPost = new Map();
    for (const d of snap.docs) {
      const data = d.data();
      const postId = data.postId as string;
      const list = commentsByPost.get(postId) ?? [];
      list.push({ id: d.id, authorUid: data.authorUid, text: data.text });
      commentsByPost.set(postId, list);
    }
  });
  watch(
    query(collection(firestore, 'flyers'), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => {
      state.flyers = snap.docs.map((d) => ({ ...(d.data() as Omit<Flyer, 'id'>), id: d.id }));
    },
    'flyers',
  );
  watch(collection(firestore, 'venues'), (snap) => {
    state.venues = snap.docs.map((d) => ({ ...(d.data() as Omit<Venue, 'id'>), id: d.id }));
  });
  watch(
    query(collection(firestore, 'coletivos'), orderBy('createdAt', 'desc')),
    (snap) => {
      rawColetivos = snap.docs.map((d) => ({
        ...(d.data() as Omit<Coletivo, 'id' | 'onlineUids' | 'joinedByMe' | 'requestedByMe'>),
        id: d.id,
        memberUids: (d.data().memberUids as string[]) ?? [],
      }));
    },
    'coletivos',
  );
  watchLater(collection(firestore, 'playlists'), (snap) => {
    state.playlists = snap.docs.map((d) => ({ ...(d.data() as Omit<Playlist, 'id'>), id: d.id }));
  });
  if (meUid)
    watchLater(query(collection(firestore, 'presence'), where('online', '==', true)), (snap) => {
      // lastSeen ausente = heartbeat acabou de ser escrito e o servidor ainda
      // não confirmou (serverTimestamp pendente): é presença fresca, não
      // ausência — tratar como 0 fazia a bolinha piscar a cada heartbeat.
      const cutoff = Date.now() - 150_000;
      onlineUids = new Set(
        snap.docs
          .filter((d) => {
            const seen = millis(d.data(), 'lastSeen');
            return seen === undefined || seen > cutoff;
          })
          .map((d) => d.id),
      );
      // Digitando: sinal gravado na presença (typingIn + typingAt). O
      // cliente esconde sozinho quando o sinal envelhece (isTypingFresh).
      typingByUid = {};
      for (const d of snap.docs) {
        const data = d.data();
        const typingIn = data.typingIn as string | undefined;
        if (!typingIn || d.id === meUid) continue;
        // typingAt pendente (serverTimestamp local) = acabou de digitar.
        const atMs = millis(data, 'typingAt') ?? Date.now();
        if (Date.now() - atMs < 15_000) {
          typingByUid[d.id] = { conversationId: typingIn, atMs };
        }
      }
    });

  if (meUid) {
    const mine = (name: string) => collection(firestore, 'users', meUid, name);
    const idSet = (name: string, apply: (ids: Set<string>) => void) =>
      watch(mine(name), (snap) => apply(new Set(snap.docs.map((d) => d.id))), name);
    idSet('following', (ids) => (state.following = ids));
    idSet('likes', (ids) => (myLikes = ids));
    idSet('reposts', (ids) => (myReposts = ids));
    idSet('saves', (ids) => (mySaves = ids));
    defer(() => idSet('savedPlaylists', (ids) => (state.savedPlaylistIds = ids)));
    idSet('blocked', (ids) => (state.blocked = ids));
    idSet('hiddenFrom', (ids) => (state.hiddenFrom = ids));
    // Solicitações que eu fiz ficam em users/{alvo}/followRequests/{eu}:
    watch(
      query(collectionGroup(firestore, 'followRequests'), where('requesterUid', '==', meUid)),
      (snap) => {
        state.followRequested = new Set(snap.docs.map((d) => d.data().targetUid as string));
      },
      'followRequested',
    );
    watchLater(query(mine('notifications'), orderBy('createdAt', 'desc'), limit(100)), (snap) => {
      state.notifications = snap.docs
        // Notificações antigas de mensagem não aparecem no sino.
        .filter((d) => d.data().kind !== 'message')
        .map((d) => {
          const data = d.data();
          return {
            ...(data as Omit<AppNotification, 'id' | 'timeLabel'>),
            id: d.id,
            timeLabel: timeLabelFromMillis(millis(data)),
          };
        });
    });
    // Limpeza: tunes importadas do celular (antiga aba Minhas) saíram de
    // Salvas de vez — apaga os registros próprios uma vez ao entrar.
    // Tunes postadas/salvas do feed não são tocadas.
    defer(() => {
      void bestEffort(async () => {
        const snap = await getDocs(mine('importedTunes'));
        if (snap.empty) return;
        const batch = writeBatch(firestore);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      });
    });
    watchLater(query(mine('customSirens'), orderBy('createdAt', 'desc')), (snap) => {
      state.customSirens = snap.docs.map((d) => ({
        id: d.id,
        name: d.data().name as string,
        audioUrl: d.data().audioUrl as string,
        kind: d.data().kind === 'sample' ? ('sample' as const) : ('siren' as const),
      }));
    });
    watch(
      query(
        collection(firestore, 'conversations'),
        where('participantUids', 'array-contains', meUid),
        orderBy('updatedAt', 'desc'),
      ),
      (snap) => {
        rawConversations = snap.docs.map((d) => {
          const data = d.data();
          const participants = data.participantUids as string[];
          return {
            id: d.id,
            otherUid: participants.find((uid) => uid !== meUid) ?? '',
            updatedAt: millis(data, 'updatedAt') ?? Date.now(),
            lastReadMs: millis(data, `lastRead_${meUid}`) ?? 0,
            otherLastReadMs:
              millis(data, `lastRead_${participants.find((uid) => uid !== meUid) ?? ''}`) ?? 0,
            // deletedAt_<eu> pendente (serverTimestamp local) = excluí agora.
            deletedAtMs:
              `deletedAt_${meUid}` in data
                ? (millis(data, `deletedAt_${meUid}`) ?? Date.now())
                : 0,
          };
        });
        // Assina as mensagens de cada conversa (e cancela as que sumiram).
        const ids = new Set(rawConversations.map((c) => c.id));
        for (const [id, unsub] of messageUnsubs) {
          if (!ids.has(id)) {
            unsub();
            messageUnsubs.delete(id);
            messagesByConv.delete(id);
          }
        }
        for (const conv of rawConversations) {
          if (messageUnsubs.has(conv.id)) continue;
          const unsub = onSnapshot(
            query(
              collection(firestore, 'conversations', conv.id, 'messages'),
              orderBy('createdAt', 'asc'),
              limit(300),
            ),
            (msgSnap) => {
              anySnapshot = true;
              messagesByConv.set(
                conv.id,
                msgSnap.docs.map((d) => {
                  const data = d.data();
                  const createdMs = millis(data);
                  return {
                    ...(data as Omit<Conversation['messages'][number], 'id' | 'timeLabel'>),
                    id: d.id,
                    createdMs,
                    timeLabel: timeLabelFromMillis(createdMs),
                  } as Conversation['messages'][number];
                }),
              );
              emit();
            },
            fail,
          );
          messageUnsubs.set(conv.id, unsub);
        }
      },
    );
  }

  return () => {
    cancelled = true;
    window.clearTimeout(deferTimer);
    if (errorTimer) window.clearTimeout(errorTimer);
    unsubs.forEach((u) => u());
    messageUnsubs.forEach((u) => u());
  };
}

/* ---------------- presença ---------------- */

export function startPresence(uid: string): Unsubscribe {
  const firestore = requireDb();
  const ref = doc(firestore, 'presence', uid);
  const beat = () =>
    void setDoc(ref, { online: true, lastSeen: serverTimestamp() }, { merge: true }).catch(
      () => undefined,
    );
  beat();
  const id = window.setInterval(beat, 20_000);
  return () => {
    window.clearInterval(id);
    void setDoc(ref, { online: false, lastSeen: serverTimestamp() }, { merge: true }).catch(
      () => undefined,
    );
  };
}

/* ---------------- notificações ---------------- */

export async function notify(
  recipientUid: string,
  actorUid: string,
  kind: NotificationKind,
  text: string,
  extra: Partial<AppNotification> = {},
): Promise<void> {
  if (recipientUid === actorUid) return;
  const firestore = requireDb();
  await bestEffort(() =>
    addDoc(
      collection(firestore, 'users', recipientUid, 'notifications'),
      sanitize({ kind, text, read: false, actorUid, ...extra, createdAt: serverTimestamp() }),
    ),
  );
}

export async function markAllNotificationsRead(uid: string): Promise<void> {
  const firestore = requireDb();
  const snap = await getDocs(
    query(collection(firestore, 'users', uid, 'notifications'), where('read', '==', false)),
  );
  const batch = writeBatch(firestore);
  snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
  await batch.commit();
}

/* ---------------- perfil / social ---------------- */

export async function updateProfileDoc(uid: string, patch: Partial<UserProfile>): Promise<void> {
  const firestore = requireDb();
  const safe = sanitize({ ...patch }) as Record<string, unknown>;
  delete safe.credits;
  delete safe.uid;
  delete safe.username;
  if (Object.keys(safe).length === 0) return;
  await updateDoc(doc(firestore, 'users', uid), safe as Record<string, never>);
}

export async function setFollowing(
  meUid: string,
  targetUid: string,
  follow: boolean,
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const followingRef = doc(firestore, 'users', meUid, 'following', targetUid);
  const followerRef = doc(firestore, 'users', targetUid, 'followers', meUid);
  if (follow) {
    batch.set(followingRef, { createdAt: serverTimestamp() });
    batch.set(followerRef, { createdAt: serverTimestamp() });
  } else {
    batch.delete(followingRef);
    batch.delete(followerRef);
  }
  await batch.commit();
  const delta = follow ? 1 : -1;
  await bestEffort(() =>
    updateDoc(doc(firestore, 'users', meUid), { following: increment(delta) }),
  );
  await bestEffort(() =>
    updateDoc(doc(firestore, 'users', targetUid), { followers: increment(delta) }),
  );
  if (follow) await notify(targetUid, meUid, 'follow', `${myName} começou a te seguir`);
}

export async function setFollowRequest(
  meUid: string,
  targetUid: string,
  request: boolean,
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', targetUid, 'followRequests', meUid);
  if (request) {
    await setDoc(ref, {
      requesterUid: meUid,
      targetUid,
      createdAt: serverTimestamp(),
    });
    await notify(targetUid, meUid, 'follow', `${myName} pediu para te seguir`);
  } else {
    await deleteDoc(ref);
  }
}

export async function setRelation(
  meUid: string,
  name: 'blocked' | 'hiddenFrom',
  targetUid: string,
  on: boolean,
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', meUid, name, targetUid);
  if (on) await setDoc(ref, { createdAt: serverTimestamp() });
  else await deleteDoc(ref);
}

/* ---------------- posts ---------------- */

function postDocData(post: Post): Record<string, unknown> {
  const rest = { ...post } as Record<string, unknown>;
  delete rest.id;
  delete rest.comments;
  delete rest.likedByMe;
  delete rest.repostedByMe;
  delete rest.savedByMe;
  return sanitize({ ...rest, commentCount: post.comments.length });
}

export async function createPostDoc(post: Post): Promise<void> {
  const firestore = requireDb();
  await setDoc(doc(firestore, 'posts', post.id), {
    ...postDocData(post),
    createdAt: serverTimestamp(),
  });
  await bestEffort(() =>
    updateDoc(doc(firestore, 'users', post.authorUid), { postsCount: increment(1) }),
  );
}

async function togglePostRelation(
  meUid: string,
  name: 'likes' | 'reposts' | 'saves',
  post: Post,
  on: boolean,
  counter?: 'likeCount' | 'repostCount',
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', meUid, name, post.id);
  if (on) await setDoc(ref, { createdAt: serverTimestamp() });
  else await deleteDoc(ref);
  if (counter) {
    await bestEffort(() =>
      updateDoc(doc(firestore, 'posts', post.id), { [counter]: increment(on ? 1 : -1) }),
    );
  }
}

export async function toggleLikeDoc(meUid: string, post: Post, myName: string): Promise<void> {
  const on = !post.likedByMe;
  await togglePostRelation(meUid, 'likes', post, on, 'likeCount');
  if (on) {
    await notify(post.authorUid, meUid, 'like', `${myName} curtiu seu post`, { postId: post.id });
  }
}

export async function toggleRepostDoc(meUid: string, post: Post, myName: string): Promise<void> {
  const on = !post.repostedByMe;
  await togglePostRelation(meUid, 'reposts', post, on, 'repostCount');
  if (on) {
    await notify(post.authorUid, meUid, 'repost', `${myName} repostou seu post`, {
      postId: post.id,
    });
  }
}

export async function toggleSaveDoc(meUid: string, post: Post): Promise<void> {
  await togglePostRelation(meUid, 'saves', post, !post.savedByMe);
}

export async function addCommentDoc(
  meUid: string,
  post: Post,
  text: string,
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(collection(firestore, 'posts', post.id, 'comments'));
  await setDoc(ref, {
    postId: post.id,
    authorUid: meUid,
    text,
    createdAt: serverTimestamp(),
  });
  await bestEffort(() =>
    updateDoc(doc(firestore, 'posts', post.id), { commentCount: increment(1) }),
  );
  await notify(post.authorUid, meUid, 'comment', `${myName} comentou no seu post`, {
    postId: post.id,
  });
}

export async function registerViewDoc(postId: string): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'posts', postId), { viewCount: increment(1) });
}

/**
 * Edita publicação própria (legenda e capa da tune). As regras já permitem
 * o dono atualizar tudo menos authorUid/createdAt/contadores — sem
 * republicar regras.
 */
export async function updatePostDoc(
  postId: string,
  patch: { text: string; tune?: Post['tune'] },
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'posts', postId), sanitize({ ...patch }));
}

export async function setPostHideFlag(
  postId: string,
  field: 'hideLikes' | 'hideViews',
  value: boolean,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'posts', postId), { [field]: value });
}

/** Exclui o post de verdade: doc, comentários e relações próprias; contador -1. */
export async function deletePostDoc(meUid: string, post: Post): Promise<void> {
  const firestore = requireDb();
  // Comentários reais do servidor (id otimista local não existe lá e
  // derrubaria o batch inteiro nas regras).
  const commentsSnap = await getDocs(collection(firestore, 'posts', post.id, 'comments'));
  const batch = writeBatch(firestore);
  commentsSnap.docs.forEach((d) => batch.delete(d.ref));
  // Relações de outras pessoas (likes/reposts/saves delas) não são
  // apagáveis pelas regras e ficam órfãs sem efeito: o post some do feed.
  batch.delete(doc(firestore, 'users', meUid, 'likes', post.id));
  batch.delete(doc(firestore, 'users', meUid, 'reposts', post.id));
  batch.delete(doc(firestore, 'users', meUid, 'saves', post.id));
  batch.delete(doc(firestore, 'posts', post.id));
  await batch.commit();
  await bestEffort(() =>
    updateDoc(doc(firestore, 'users', post.authorUid), { postsCount: increment(-1) }),
  );
}

/* ---------------- coletivos / locais / flyers / playlists ---------------- */

export async function createColetivoDoc(coletivo: Coletivo): Promise<void> {
  const firestore = requireDb();
  const { id, ...rest } = coletivo;
  delete (rest as Record<string, unknown>).onlineUids;
  delete (rest as Record<string, unknown>).joinedByMe;
  delete (rest as Record<string, unknown>).requestedByMe;
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'coletivos', id), {
    ...sanitize(rest),
    createdAt: serverTimestamp(),
  });
  // Marcador que garante 1 coletivo por conta nas regras.
  batch.set(doc(firestore, 'users', coletivo.ownerUid!, 'meta', 'coletivo'), {
    coletivoId: id,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function setColetivoMembership(
  meUid: string,
  coletivo: Coletivo,
  join: boolean,
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivo.id), {
    memberUids: join ? arrayUnion(meUid) : arrayRemove(meUid),
    // Sair limpa cargo/admin/solicitação junto.
    ...(join
      ? {}
      : {
          adminUids: arrayRemove(meUid),
          joinRequestUids: arrayRemove(meUid),
          [`customRoles.${meUid}`]: deleteField(),
        }),
  });
  if (join && coletivo.ownerUid) {
    await notify(
      coletivo.ownerUid,
      meUid,
      'coletivo',
      `${myName} entrou no coletivo ${coletivo.name}`,
      { coletivoId: coletivo.id },
    );
  }
}

/** Dono edita nome/descrição/privacidade/foto/banner do coletivo. */
export async function updateColetivoDoc(
  coletivoId: string,
  patch: Partial<Pick<Coletivo, 'name' | 'description' | 'isPrivate' | 'photoUrl' | 'bannerUrl'>>,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivoId), sanitize(patch));
}

/** Solicitar entrar (privado) ou cancelar a solicitação. */
export async function setColetivoJoinRequest(
  meUid: string,
  coletivo: Coletivo,
  request: boolean,
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivo.id), {
    joinRequestUids: request ? arrayUnion(meUid) : arrayRemove(meUid),
  });
  if (request) {
    const targets = [coletivo.ownerUid, ...(coletivo.adminUids ?? [])].filter(
      (uid): uid is string => Boolean(uid && uid !== meUid),
    );
    await Promise.all(
      [...new Set(targets)].map((uid) =>
        notify(uid, meUid, 'coletivo', `${myName} quer entrar no coletivo ${coletivo.name}`, {
          coletivoId: coletivo.id,
        }),
      ),
    );
  }
}

/** Dono/admin aprova (vira membro) ou recusa uma solicitação. */
export async function decideColetivoJoinRequest(
  actorUid: string,
  coletivo: Coletivo,
  requesterUid: string,
  approve: boolean,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivo.id), {
    joinRequestUids: arrayRemove(requesterUid),
    ...(approve ? { memberUids: arrayUnion(requesterUid) } : {}),
  });
  if (approve) {
    await notify(
      requesterUid,
      actorUid,
      'coletivo',
      `Sua solicitação foi aprovada: você entrou no coletivo ${coletivo.name}`,
      { coletivoId: coletivo.id },
    );
  }
}

/** Dono/admin expulsa um membro (limpa cargo/admin junto). */
export async function expelColetivoMember(
  actorUid: string,
  coletivo: Coletivo,
  targetUid: string,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivo.id), {
    memberUids: arrayRemove(targetUid),
    adminUids: arrayRemove(targetUid),
    joinRequestUids: arrayRemove(targetUid),
    [`customRoles.${targetUid}`]: deleteField(),
  });
  await notify(targetUid, actorUid, 'coletivo', `Você foi removido do coletivo ${coletivo.name}`, {
    coletivoId: coletivo.id,
  });
}

/** Só o dono dá/remove o cargo de administrador. */
export async function setColetivoAdmin(
  coletivoId: string,
  targetUid: string,
  admin: boolean,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivoId), {
    adminUids: admin ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
}

/** Só o dono define/remove o cargo personalizado (só o nome). */
export async function setColetivoCustomRole(
  coletivoId: string,
  targetUid: string,
  role: string | null,
): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'coletivos', coletivoId), {
    [`customRoles.${targetUid}`]: role?.trim() ? role.trim().slice(0, 30) : deleteField(),
  });
}

export async function createVenueDoc(venue: Venue, ownerUid: string): Promise<void> {
  const firestore = requireDb();
  const { id, ...rest } = venue;
  await setDoc(doc(firestore, 'venues', id), {
    ...sanitize(rest),
    ownerUid,
    createdAt: serverTimestamp(),
  });
}

export async function createFlyerDoc(flyer: Flyer, authorUid: string): Promise<void> {
  const firestore = requireDb();
  const { id, ...rest } = flyer;
  await setDoc(doc(firestore, 'flyers', id), {
    ...sanitize(rest),
    authorUid,
    createdAt: serverTimestamp(),
  });
}

export async function savePlaylistDoc(playlist: Playlist): Promise<void> {
  const firestore = requireDb();
  const { id, ...rest } = playlist;
  await setDoc(
    doc(firestore, 'playlists', id),
    { ...sanitize(rest), createdAt: serverTimestamp() },
    { merge: true },
  );
}

export async function deletePlaylistDoc(playlistId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'playlists', playlistId));
}

export async function setSavedPlaylist(
  meUid: string,
  playlistId: string,
  saved: boolean,
): Promise<void> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', meUid, 'savedPlaylists', playlistId);
  if (saved) await setDoc(ref, { createdAt: serverTimestamp() });
  else await deleteDoc(ref);
}

/* ---------------- conversas ---------------- */

export async function ensureConversation(meUid: string, otherUid: string): Promise<string> {
  const firestore = requireDb();
  const id = conversationIdFor(meUid, otherUid);
  await setDoc(
    doc(firestore, 'conversations', id),
    {
      participantUids: [meUid, otherUid].sort(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return id;
}

export async function sendMessageDoc(
  meUid: string,
  otherUid: string,
  message: {
    text?: string;
    postId?: string;
    flyer?: Flyer;
    playlist?: Playlist;
    replyTo?: { id: string; senderUid: string; text: string };
  },
  myName: string,
): Promise<void> {
  const firestore = requireDb();
  const convId = await ensureConversation(meUid, otherUid);
  const batch = writeBatch(firestore);
  const ref = doc(collection(firestore, 'conversations', convId, 'messages'));
  batch.set(ref, sanitize({ senderUid: meUid, ...message, createdAt: serverTimestamp() }));
  batch.set(
    doc(firestore, 'conversations', convId),
    { updatedAt: serverTimestamp(), [`lastRead_${meUid}`]: serverTimestamp() },
    { merge: true },
  );
  await batch.commit();
  void bestEffort(() => setTypingDoc(meUid, null));
  // Mensagem NÃO gera notificação no sino: o aviso é a bolinha de não
  // lidas em Mensagens/Coletivos. (myName fica na assinatura p/ compat.)
  void myName;
}

export async function markConversationReadDoc(meUid: string, convId: string): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'conversations', convId),
    { [`lastRead_${meUid}`]: serverTimestamp() },
    { merge: true },
  );
}

/** Sinal de "digitando" na presença; null limpa (enviou/parou/saiu). */
export async function setTypingDoc(uid: string, conversationId: string | null): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'presence', uid),
    conversationId
      ? { online: true, typingIn: conversationId, typingAt: serverTimestamp() }
      : { typingIn: deleteField(), typingAt: deleteField() },
    { merge: true },
  );
}

/** Exclui a conversa só pra mim: some da minha lista até mensagem nova. */
export async function deleteConversationDoc(meUid: string, convId: string): Promise<void> {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'conversations', convId),
    { [`deletedAt_${meUid}`]: serverTimestamp() },
    { merge: true },
  );
}

/** Exclui a própria mensagem: vira "Mensagem excluída" pros dois lados. */
export async function deleteMessageDoc(convId: string, messageId: string): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'conversations', convId, 'messages', messageId), {
    deleted: true,
    text: deleteField(),
    postId: deleteField(),
    flyer: deleteField(),
    playlist: deleteField(),
    replyTo: deleteField(),
  });
}

/* ---------------- créditos (anúncio premiado) ---------------- */

/** Delta fixo de +/-10 validado nas regras; saldo nunca fica negativo. */
export async function adjustCredits(uid: string, delta: 10 | -10): Promise<boolean> {
  const firestore = requireDb();
  const ref = doc(firestore, 'users', uid);
  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(ref);
    const credits = (snap.data()?.credits as number) ?? 0;
    if (credits + delta < 0) return false;
    tx.update(ref, { credits: credits + delta });
    return true;
  });
}

/* ---------------- mixer importados ---------------- */

export async function saveCustomSiren(uid: string, siren: CustomSiren): Promise<void> {
  const firestore = requireDb();
  await setDoc(doc(firestore, 'users', uid, 'customSirens', siren.id), {
    name: siren.name,
    audioUrl: siren.audioUrl,
    kind: siren.kind ?? 'siren',
    createdAt: serverTimestamp(),
  });
}

export async function deleteCustomSiren(uid: string, sirenId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, 'users', uid, 'customSirens', sirenId));
}

/* ---------------- estatísticas ---------------- */

export async function recordStatsEvent(
  actorUid: string,
  type: 'profileVisit' | 'mapView' | 'directions' | 'flyerView',
  extra: { targetUid?: string; venueId?: string; flyerId?: string } = {},
): Promise<void> {
  if (extra.targetUid === actorUid) return;
  const firestore = requireDb();
  await addDoc(
    collection(firestore, 'statsEvents'),
    sanitize({ type, actorUid, ...extra, createdAt: serverTimestamp() }),
  );
}

export interface RealStats {
  visits7: number;
  visits30: number;
  dailyVisits: number[];
  mapViews: number;
  directionsClicks: number;
  flyerViews: number;
}

export async function fetchRealStats(uid: string): Promise<RealStats> {
  const firestore = requireDb();
  const since = Date.now() - 30 * 24 * 3600 * 1000;
  const snap = await getDocs(
    query(collection(firestore, 'statsEvents'), where('targetUid', '==', uid)),
  );
  const daily = new Array(7).fill(0) as number[];
  let visits7 = 0;
  let visits30 = 0;
  let mapViews = 0;
  let directionsClicks = 0;
  let flyerViews = 0;
  for (const d of snap.docs) {
    const data = d.data();
    const ms = millis(data) ?? 0;
    if (ms < since) continue;
    if (data.type === 'profileVisit') {
      visits30 += 1;
      const ageDays = Math.floor((Date.now() - ms) / (24 * 3600 * 1000));
      if (ageDays < 7) {
        visits7 += 1;
        daily[6 - ageDays] += 1;
      }
    } else if (data.type === 'mapView') mapViews += 1;
    else if (data.type === 'directions') directionsClicks += 1;
    else if (data.type === 'flyerView') flyerViews += 1;
  }
  return { visits7, visits30, dailyVisits: daily, mapViews, directionsClicks, flyerViews };
}
