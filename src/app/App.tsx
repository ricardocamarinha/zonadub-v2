import { Suspense, lazy, useEffect, useRef, useState, type ComponentType } from 'react';
import { BottomNav } from '../components/BottomNav';
import { Header } from '../components/Header';
import { LibraryPlayerBar } from '../components/LibraryPlayer';
import { UploadProgress } from '../components/UploadProgress';
import { HomePage } from '../features/home/HomePage';
import { useSkeleton } from '../hooks/useSkeleton';
import { BOOT_DATA_TIMEOUT_MS, bootFinished, bootProgress } from '../lib/bootGate';
import { CURIOSITIES } from '../data/curiosities';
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

/**
 * Tela neutra de sessão: enquanto o login salvo ainda está sendo resolvido
 * (ou o serviço está indisponível), é só isto que aparece — nunca a tela de
 * deslogado piscando para quem já está logado.
 */
function SessionGate({ unavailable, progress = 0 }: { unavailable: boolean; progress?: number }) {
  // Uma curiosidade do blog a cada abertura: o tempo de carregar é o
  // tempo de ler rapidinho. Sorteada uma vez por montagem da tela.
  const [curiosity] = useState(() => CURIOSITIES[Math.floor(Math.random() * CURIOSITIES.length)]);
  return (
    <div className="app-shell">
      <main className="app-main">
        <div
          className="page auth-page loading-page"
          role="status"
          aria-label={unavailable ? 'Indisponível' : 'Carregando'}
        >
          <img src="/assets/logo-zonadub.webp" alt="ZonaDub" className="auth-logo" />
          {unavailable ? (
            <>
              <p>ZonaDub indisponível no momento.</p>
              <p className="auth-note">Tenta de novo em instantes.</p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => window.location.reload()}
              >
                Tentar de novo
              </button>
            </>
          ) : (
            <>
              <div
                className="loading-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <div
                  className="loading-bar-fill"
                  style={{ transform: `scaleX(${progress / 100})` }}
                />
              </div>
              <div className="loading-curiosity">
                <strong>{curiosity.title}</strong>
                <p>{curiosity.text}</p>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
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

/**
 * Portão de abertura: segura a tela de carregamento até a barrinha
 * preencher 100% UMA vez E auth + dados iniciais estarem prontos — aí o
 * sistema já aparece correto (sem piscar "Seguir" de quem já segue, sem
 * coletivo/posts em estado intermediário). Se os dados demorarem, a barra
 * segura perto do fim; timeout de segurança nunca trava a abertura.
 */
function useBootGate(ready: boolean): { booted: boolean; progress: number } {
  const [booted, setBooted] = useState(false);
  const [progress, setProgress] = useState(0);
  const startRef = useRef<number | null>(null);
  const readyAtRef = useRef<number | null>(null);
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(() => {
    if (booted) return;
    if (startRef.current === null) startRef.current = performance.now();
    let raf = 0;
    const tick = () => {
      const elapsed = performance.now() - (startRef.current ?? performance.now());
      if (readyRef.current && readyAtRef.current === null) readyAtRef.current = elapsed;
      setProgress(bootProgress(elapsed, readyAtRef.current));
      if (bootFinished(elapsed, readyAtRef.current)) {
        setProgress(100);
        // Um instante em 100% antes de revelar tudo já carregado.
        window.setTimeout(() => setBooted(true), 60);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [booted]);

  return { booted, progress };
}

export function App() {
  const {
    tab,
    profileUid,
    toast,
    notificationsOpen,
    sendTarget,
    createKind,
    playlistTune,
    authStatus,
    dataReady,
    publishing,
  } = useApp();
  const loading = useSkeleton(tab);

  // Segurança: se algum snapshot inicial nunca chegar (rede/index), revela
  // mesmo assim depois do timeout — nunca trava na tela de carregamento.
  const [dataTimedOut, setDataTimedOut] = useState(false);
  useEffect(() => {
    if (authStatus === 'loading' || dataReady) return;
    const id = window.setTimeout(() => setDataTimedOut(true), BOOT_DATA_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [authStatus, dataReady]);

  const bootReady =
    authStatus === 'unconfigured' ||
    authStatus === 'error' ||
    (authStatus !== 'loading' && (dataReady || dataTimedOut));
  const { booted, progress } = useBootGate(bootReady);

  // Depois que a Home já abriu e o aparelho está ocioso, baixa as abas
  // secundárias em segundo plano: trocar de aba fica instantâneo sem
  // pesar a abertura (e sem gastar dados em conexão econômica/lenta).
  useEffect(() => {
    if (authStatus === 'loading' || authStatus === 'unconfigured' || authStatus === 'error') {
      return;
    }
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
  }, [authStatus]);

  if (!booted) {
    if (authStatus === 'unconfigured' || authStatus === 'error') {
      return <SessionGate unavailable />;
    }
    return <SessionGate unavailable={false} progress={progress} />;
  }

  return (
    <div className="app-shell">
      <Header />
      <LibraryPlayerBar />
      {/* Publicando em segundo plano: folha fechou, barrinha abaixo do header. */}
      {publishing && (
        <div className="publish-bar" role="status" aria-live="polite">
          <UploadProgress label={publishing.label} percent={publishing.percent} />
        </div>
      )}
      <main className="app-main">
        <div key={profileUid ? `profile-${profileUid}` : tab} className="page-transition">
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
        </div>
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
