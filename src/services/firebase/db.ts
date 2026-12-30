import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './config';
import type { Post, UserProfile } from '../../types';

/**
 * Camada de dados do Firestore.
 * Coleções: users, usernames, posts, coletivos, conversations, flyers, venues.
 * Saldo de créditos e estatísticas são escritos SOMENTE pelas Cloud Functions.
 */

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  if (!db) return true;
  const snap = await getDoc(doc(db, 'usernames', username.toLowerCase()));
  return !snap.exists();
}

/** Registro no primeiro acesso: reserva o @ e cria o perfil numa transação. */
export async function registerProfile(profile: UserProfile): Promise<void> {
  if (!db) throw new Error('Firebase não configurado.');
  const username = profile.username.toLowerCase();
  await runTransaction(db, async (tx) => {
    const usernameRef = doc(db!, 'usernames', username);
    const existing = await tx.get(usernameRef);
    if (existing.exists()) throw new Error('Esse @ já está em uso.');
    tx.set(usernameRef, { uid: profile.uid, createdAt: serverTimestamp() });
    const clean = Object.fromEntries(
      Object.entries({ ...profile, username, credits: 0 }).filter(([, v]) => v !== undefined),
    );
    tx.set(doc(db!, 'users', profile.uid), { ...clean, createdAt: serverTimestamp() });
  });
}

export async function updateProfile(uid: string, patch: Partial<UserProfile>): Promise<void> {
  if (!db) return;
  const safePatch = { ...patch };
  delete safePatch.credits; // saldo só muda pelas Cloud Functions
  await updateDoc(doc(db, 'users', uid), safePatch);
}

export async function createPost(post: Omit<Post, 'id'>): Promise<string | null> {
  if (!db) return null;
  const ref = await addDoc(collection(db, 'posts'), {
    ...post,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export function watchFeed(onPosts: (posts: Post[]) => void): Unsubscribe {
  if (!db) return () => undefined;
  const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(q, (snap) => {
    onPosts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) })));
  });
}

export async function sendMessage(
  conversationId: string,
  senderUid: string,
  text: string,
): Promise<void> {
  if (!db) return;
  await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
    senderUid,
    text,
    createdAt: serverTimestamp(),
  });
  await setDoc(
    doc(db, 'conversations', conversationId),
    { updatedAt: serverTimestamp(), lastMessage: text },
    { merge: true },
  );
}

export function watchConversations(uid: string, onChange: (ids: string[]) => void): Unsubscribe {
  if (!db) return () => undefined;
  const q = query(
    collection(db, 'conversations'),
    where('participantUids', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
  );
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => d.id)));
}

export { isFirebaseConfigured };
