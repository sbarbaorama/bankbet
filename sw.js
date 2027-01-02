// Service worker: l'app funziona offline partendo dai file salvati (cache-first).
// Ogni pubblicazione cambia CACHE: il nuovo service worker scarica i file aggiornati direttamente
// dal server (senza passare dalla cache HTTP), si attiva subito e l'app mostra "Aggiorna".
const CACHE = 'bankbet-v51';
const LOGHI = 'bankbet-loghi-v1'; // i loghi letti dal repository privato (js/app.js): restano da una versione all'altra
const SHELL = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/calc.js', 'js/sync.js', 'js/chart.js', 'js/staking.js', 'js/signals.js', 'js/segnali.js', 'js/laboratorio.js', 'js/mercati.js', 'js/sistema.js', 'js/conti.js', 'js/piani.js', 'js/diretta.js', 'js/live.js',
  'js/loghi.js', 'js/maglia.js', 'js/arrivi.js',
  'fonts/archivo-latin.woff2', 'fonts/archivo-latin-ext.woff2', 'fonts/archivo-narrow-latin.woff2', 'fonts/archivo-narrow-latin-ext.woff2',
  'img/icona.webp', 'img/monete.webp', 'img/podio.webp', 'img/tabellone.webp', 'img/schedina.webp', 'img/lavagna.webp', 'img/fischietto.webp', 'img/pallone-calcio.webp', 'img/pallone-basket.webp', 'img/pallone-volley.webp', 'img/pallone-pingpong.webp',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

// cache: 'reload' riscarica tutti i file a ogni nuova versione di questo file, anche a parità di CACHE.
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== LOGHI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return; // API GitHub: sempre rete
  // File dell'app: sempre la versione di questa cache (niente file di versioni diverse mescolati).
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      } catch {
        return (await cache.match('index.html')) || Response.error();
      }
    }),
  );
});
