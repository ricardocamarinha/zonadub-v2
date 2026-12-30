import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { LibraryPlayerProvider } from './app/libraryPlayer';
import { AppProvider } from './app/store';
import './styles/global.css';

document.documentElement.dataset.theme = 'dark';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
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
