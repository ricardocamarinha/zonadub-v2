import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

/**
 * Inicialização condicional do Firebase.
 * Sem as variáveis VITE_FIREBASE_* no .env, `isFirebaseConfigured` é false
 * e o app roda em MODO DEMO (dados locais + login Google simulado).
 * Com o .env preenchido, usa o Firebase real do Ricardo.
 */
import { isFirebaseConfigured } from './env';

const env = import.meta.env;

export { isFirebaseConfigured };

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
  // Teste local com emuladores: VITE_FIREBASE_EMULATOR=1 (nunca em produção).
  if (env.VITE_FIREBASE_EMULATOR === '1') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }
}

export { app, auth, db, storage };
export const vapidKey: string | undefined = env.VITE_FIREBASE_VAPID_KEY || undefined;
