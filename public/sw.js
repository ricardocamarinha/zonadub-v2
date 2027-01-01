/* Service worker do ZonaDub (PWA) — sempre a última versão subida.
   - Navegação (HTML): rede primeiro, sem cache HTTP (no-store). O HTML
     novo aponta pros assets novos; cache só entra como reserva offline.
   - Assets com hash do Vite (/assets/*-<hash>.js|css): cache primeiro,
     são imutáveis — versão nova tem nome novo.
   - Resto da mesma origem (logo, ícones, manifest): mostra o cache e
     revalida na rede por trás (stale-while-revalidate).
   - install com skipWaiting + activate com clients.claim: a versão nova
     assume na hora; o app recarrega uma vez no controllerchange
     (src/main.tsx), então nunca fica tela velha depois de um deploy.
   Para push (FCM) na web, troque/estenda este arquivo pelo
   firebase-messaging-sw.js conforme o README. */
const CACHE = 'zonadub-v2';
const CORE = ['/manifest.webmanifest', '/assets/logo-zonadub.webp'];
const HASHED_ASSET = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.allSettled(CORE.map((url) => c.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/* Só guarda resposta boa e que não seja o HTML do fallback da SPA
   (rewrite devolve index.html pra rota/arquivo inexistente — guardar
   isso como se fosse JS/CSS quebraria a próxima abertura). */
function cacheable(res) {
  return res.ok && !(res.headers.get('content-type') || '').includes('text/html');
}

function putInCache(request, res) {
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(request, copy));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // tiles do mapa e Firebase vão direto à rede

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((res) => {
          if (res.ok) putInCache('/', res);
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  if (HASHED_ASSET.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (cacheable(res)) putInCache(request, res);
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request, { cache: 'reload' })
        .then((res) => {
          if (cacheable(res)) putInCache(request, res);
          return res;
        })
        .catch(() => hit);
      return hit || network;
    }),
  );
});
