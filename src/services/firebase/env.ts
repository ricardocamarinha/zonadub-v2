/** Só a checagem de configuração — sem importar o SDK do Firebase,
 *  para o chunk pesado só baixar quando ele for realmente usado. */
export const isFirebaseConfigured = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_FIREBASE_APP_ID,
);
