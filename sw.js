// Works without a connection after the first visit. The network comes first, so a new version is
// never held back by an old copy.
const CACHE = 'roadstead-2.0.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'styles/main.css',
  'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-180.png',
  'assets/fonts/anybody-latin.woff2', 'assets/fonts/anybody-latin-ext.woff2', 'assets/fonts/atkinson-latin.woff2', 'assets/fonts/atkinson-latin-ext.woff2',
  'src/main.js',
  'src/i18n/index.js', 'src/i18n/en.js', 'src/i18n/tr.js',
  'src/sim/config.js', 'src/sim/engine.js', 'src/sim/experiment.js', 'src/sim/nature.js', 'src/sim/planner.js', 'src/sim/report.js', 'src/sim/rng.js', 'src/sim/shifts.js', 'src/sim/worker.js',
  'src/ui/card.js', 'src/ui/evidence.js', 'src/ui/sheets.js',
  'src/view/dom.js', 'src/view/layout.js', 'src/view/plan.js', 'src/view/poses.js', 'src/view/ships.js', 'src/view/stage.js',
];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('roadstead-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) cache.put(e.request, fresh.clone());
      return fresh;
    } catch (err) {
      const kept = await cache.match(e.request, { ignoreSearch: true });
      if (kept) return kept;
      throw err;
    }
  })());
});
