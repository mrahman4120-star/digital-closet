// Offline support. App files: network first (so updates arrive), cache as the offline fallback.
// The large AI model and libraries: cache first (they never change for a given version).
const CACHE = 'closet-v2';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/body.js', 'js/render3d.js', 'js/store.js', 'js/imagetools.js',
  'vendor/three.module.min.js', 'vendor/ort/ort.wasm.min.mjs', 'vendor/ort/ort-wasm-simd-threaded.mjs', 'vendor/ort/ort-wasm-simd-threaded.wasm',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const put = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const heavy = url.pathname.includes('/models/') || url.pathname.includes('/vendor/');
  e.respondWith(heavy
    ? caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => put(e.request, r)))
    : fetch(e.request).then(r => put(e.request, r)).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
