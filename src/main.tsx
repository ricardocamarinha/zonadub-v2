import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { LibraryPlayerProvider } from './app/libraryPlayer';
import { AppProvider } from './app/store';
import './styles/global.css';

document.documentElement.dataset.theme = 'dark';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Versão nova assumiu o controle: recarrega uma vez pra tela nunca
  // ficar na atualização antiga. Só quando já havia um SW controlando
  // (primeira instalação não recarrega) e com trava anti-loop.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    try {
      const last = Number(sessionStorage.getItem('zonadub-sw-reload') || 0);
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem('zonadub-sw-reload', String(Date.now()));
    } catch {
      /* sessionStorage indisponível: a trava `reloading` segura o loop */
    }
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        // Checa atualização já na abertura, ao voltar pra aba e a cada
        // 30 min com o app aberto — deploy novo entra sem esperar fechar.
        void registration.update().catch(() => undefined);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void registration.update().catch(() => undefined);
          }
        });
        window.setInterval(() => void registration.update().catch(() => undefined), 30 * 60 * 1000);
      })
      .catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <LibraryPlayerProvider>
        <App />
      </LibraryPlayerProvider>
    </AppProvider>
  </StrictMode>,
);
