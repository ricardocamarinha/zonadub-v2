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
    throw new Error('Serviço indisponível no momento.');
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

/**
 * Observa a sessão. O primeiro callback só dispara depois que o Firebase
 * Auth restaura o login salvo no aparelho — é esse sinal que libera a tela
 * (antes dele, o app mostra só o carregamento neutro).
 */
export function watchAuth(
  callback: (user: User | null) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!auth) {
    onError?.(new Error('Serviço indisponível no momento.'));
    return () => undefined;
  }
  return onAuthStateChanged(auth, callback, onError);
}
