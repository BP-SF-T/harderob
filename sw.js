// Офлайн: спершу мережа (щоб оновлення доходили), без неї — кеш.
// На цьому ж домені живуть інші сайти, тому чистимо тільки свої старі кеші.
const PREFIX = 'harderob-';
const CACHE = PREFIX + 'v2';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'fit.js', 'photo.js', 'ui.js', 'store.js', 'logic.js', 'merge.js', 'cloud.js', 'sync.js', 'serif.woff2', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', e => {
  self.skipWaiting();
  // reload: не брати стару копію з HTTP-кешу браузера
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) }).then(async r => {
    if (!r.ok) throw new Error(r.status);
    const copy = r.clone();
    await r.clone().arrayBuffer(); // обірвалося на півдорозі — беремо з кешу
    e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    return r;
  }).catch(async () => (await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true })) || Response.error()));
});
