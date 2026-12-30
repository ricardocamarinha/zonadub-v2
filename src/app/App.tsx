import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import { BottomNav } from '../components/BottomNav';
import { Header } from '../components/Header';
import { LibraryPlayerBar } from '../components/LibraryPlayer';
import { HomePage } from '../features/home/HomePage';
import { useSkeleton } from '../hooks/useSkeleton';
import { useApp } from './store';

// Fora do caminho inicial: só a Home (primeira tela) entra no bundle de
// abertura. Abas secundárias e folhas baixam sob demanda, na primeira
// vez que a pessoa abre cada uma — abertura mais leve no celular.
const MapPage = lazy(() => import('../features/map/MapPage'));
const MixerPage = lazy(() => import('../features/mixer/MixerPage'));
const ColetivosPage = lazy(() =>
  import('../features/coletivos/ColetivosPage').then((m) => ({ default: m.ColetivosPage })),
);
const ProfilePage = lazy(() =>
  import('../features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const CreateSheets = lazy(() =>
  import('../components/CreateSheets').then((m) => ({ default: m.CreateSheets })),
);
const NotificationsPanel = lazy(() =>
  import('../components/Overlays').then((m) => ({ default: m.NotificationsPanel })),
);
const SendSheet = lazy(() =>
  import('../components/Overlays').then((m) => ({ default: m.SendSheet })),
);
const AddToPlaylistSheet = lazy(() =>
  import('../components/PlaylistSheet').then((m) => ({ default: m.AddToPlaylistSheet })),
);

/**
 * Folha sob demanda: o chunk só baixa quando a folha abre pela primeira
 * vez; depois ela fica montada (fechar/abrir continua instantâneo e o
 * estado interno da folha não se perde).
 */
function LazySheet({ open, component: Component }: { open: boolean; component: ComponentType }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  if (!open && !mounted) return null;
  return (
    <Suspense fallback={null}>
      <Component />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="page skeleton-page" aria-label="Carregando">
      <div className="skeleton skeleton--title" />
      <div className="skeleton skeleton--card" />
      <div className="skeleton skeleton--line" />
      <div className="skeleton skeleton--line short" />
      <div className="skeleton skeleton--card" />
    </div>
  );
}

export function App() {
  const { tab, profileUid, toast, notificationsOpen, sendTarget, createKind, playlistTune } =
    useApp();
  const loading = useSkeleton(tab);

  // Depois que a Home já abriu e o aparelho está ocioso, baixa as abas
  // secundárias em segundo plano: trocar de aba fica instantâneo sem
  // pesar a abertura (e sem gastar dados em conexão econômica/lenta).
  useEffect(() => {
    const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return;
    const prefetch = () => {
      void import('../features/coletivos/ColetivosPage');
      void import('../features/profile/ProfilePage');
      void import('../components/CreateSheets');
    };
    const idle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idle.requestIdleCallback) {
      const id = idle.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => idle.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(prefetch, 3000);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="app-shell">
      <Header />
      <LibraryPlayerBar />
      <main className="app-main">
        {loading ? (
          <Skeleton />
        ) : profileUid ? (
          <Suspense fallback={<Skeleton />}>
            <ProfilePage viewingUid={profileUid} />
          </Suspense>
        ) : tab === 'home' ? (
          <HomePage />
        ) : tab === 'map' ? (
          <Suspense fallback={<Skeleton />}>
            <MapPage />
          </Suspense>
        ) : tab === 'coletivos' ? (
          <Suspense fallback={<Skeleton />}>
            <ColetivosPage />
          </Suspense>
        ) : tab === 'mixer' ? (
          <Suspense fallback={<Skeleton />}>
            <MixerPage />
          </Suspense>
        ) : (
          <Suspense fallback={<Skeleton />}>
            <ProfilePage />
          </Suspense>
        )}
      </main>
      <BottomNav />
      <LazySheet open={notificationsOpen} component={NotificationsPanel} />
      <LazySheet open={Boolean(sendTarget)} component={SendSheet} />
      <LazySheet open={Boolean(playlistTune)} component={AddToPlaylistSheet} />
      <LazySheet open={createKind !== null} component={CreateSheets} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
