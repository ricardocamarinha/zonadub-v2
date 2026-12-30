import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from './config';

export interface GoogleAccount {
  uid: string;
  name: string;
  email: string;
  photoUrl?: string;
}

/**
 * Login somente com Google (decisão do produto).
 * Web: popup do Firebase Auth. Android (Capacitor): o popup não funciona
 * dentro do WebView — use um plugin nativo de Google Sign-In e troque o
 * idToken por credencial do Firebase (signInWithCredential). Ver README.
 */
export async function signInWithGoogle(): Promise<GoogleAccount> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase não configurado: use o login simulado do modo demo.');
  }
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const user = result.user;
  return {
    uid: user.uid,
    name: user.displayName ?? 'Sem nome',
    email: user.email ?? '',
    photoUrl: user.photoURL ?? undefined,
  };
}

export async function signOutFirebase(): Promise<void> {
  if (auth) await signOut(auth);
}

export function watchAuth(callback: (user: User | null) => void): () => void {
  if (!auth) return () => undefined;
  return onAuthStateChanged(auth, callback);
}
