import L from 'leaflet';

/**
 * Tiles do mapa — padrão grátis e confiável, sem chave:
 * OpenStreetMap → OpenStreetMap (subdomínios) → OpenStreetMap HOT.
 * (CARTO saiu: passou a devolver tile 200 com marca "API KEY REQUIRED",
 * então o fallback por erro nunca disparava.) No tema escuro, o CSS
 * escurece os tiles do OSM com filtro. Se `VITE_MAPTILER_KEY` estiver
 * definida, o MapTiler entra na frente e os gratuitos viram reserva.
 *
 * Confiabilidade: só troca de provedor após erros seguidos sem nenhum
 * tile carregar (erro isolado/transitório não derruba o provedor bom);
 * se todos falharem (rede/VPN do aparelho), avisa via `onAllFailed` e
 * tenta a cadeia de novo a cada 15s enquanto o mapa estiver montado —
 * sem tela branca permanente. Tile que falha vira transparente
 * (errorTileUrl), nunca ícone quebrado.
 */

interface TileProvider {
  url: string;
  options: L.TileLayerOptions;
}

// PNG transparente 1×1 para tile com erro não mostrar ícone quebrado.
const TRANSPARENT_TILE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function tileProviders(theme: 'dark' | 'light'): TileProvider[] {
  const dark = theme === 'dark';
  const providers: TileProvider[] = [];
  const maptilerKey = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (maptilerKey) {
    providers.push({
      url: `https://api.maptiler.com/maps/${dark ? 'dataviz-dark' : 'streets-v2'}/{z}/{x}/{y}.png?key=${maptilerKey}`,
      options: { maxZoom: 20, attribution: '© MapTiler © OpenStreetMap', className: 'zd-tiles-themed' },
    });
  }
  providers.push(
    {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap', className: 'zd-tiles-light' },
    },
    {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: {
        maxZoom: 20,
        maxNativeZoom: 19,
        subdomains: 'abc',
        attribution: '© OpenStreetMap',
        className: 'zd-tiles-light',
      },
    },
    {
      url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      options: {
        maxZoom: 20,
        maxNativeZoom: 19,
        subdomains: 'abc',
        attribution: '© OpenStreetMap © HOT',
        className: 'zd-tiles-light',
      },
    },
  );
  return providers;
}

/**
 * Adiciona a camada de tiles com fallback em cadeia. Retorna a função
 * de limpeza (remove a camada e cancela a nova tentativa agendada).
 */
export function addTileLayerWithFallback(
  map: L.Map,
  theme: 'dark' | 'light',
  onAllFailed?: (failed: boolean) => void,
): () => void {
  const providers = tileProviders(theme);
  let disposed = false;
  let layer: L.TileLayer | null = null;
  let retryTimer: number | undefined;

  const mount = (index: number) => {
    if (disposed) return;
    const provider = providers[index];
    let consecutiveErrors = 0;
    let loadedAny = false;
    layer = L.tileLayer(provider.url, {
      ...provider.options,
      errorTileUrl: TRANSPARENT_TILE,
      updateWhenIdle: false,
      keepBuffer: 2,
    });
    layer.on('tileload', () => {
      loadedAny = true;
      consecutiveErrors = 0;
      onAllFailed?.(false);
    });
    layer.on('tileerror', () => {
      if (disposed || loadedAny) return;
      consecutiveErrors += 1;
      if (consecutiveErrors < 3) return;
      layer?.remove();
      layer = null;
      if (index + 1 < providers.length) {
        mount(index + 1);
      } else {
        // Todos os provedores falharam (rede/VPN): avisa e tenta de novo
        // sozinho — quando a conexão voltar, o mapa se recupera.
        onAllFailed?.(true);
        retryTimer = window.setTimeout(() => mount(0), 15000);
      }
    });
    layer.addTo(map);
  };

  mount(0);

  return () => {
    disposed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    layer?.remove();
    layer = null;
  };
}
