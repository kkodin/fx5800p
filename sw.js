const CACHE = 'pocket-calc-v3-20261129-v1424';
const ASSETS = ['./', './index.html', './help.html', './style.css?v=1.4.24', './engine.js?v=1.4.24', './angle.js?v=1.4.24', './basic.js?v=1.4.24', './formulas.js?v=1.4.24', './import.js?v=1.4.24', './complete.js?v=1.4.24', './flick.js?v=1.4.24', './modes.js?v=1.4.24', './mathx.js?v=1.4.24', './app.js?v=1.4.24', './curveview.js?v=1.4.24', './curveapp.js?v=1.4.24', './editor.html', './editor.css?v=1.4.24', './editor.js?v=1.4.24', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './genba.html', './genba.css?v=1.4.24', './geo.js?v=1.4.24', './points.js?v=1.4.24', './store.js?v=1.4.24', './dialog.js?v=1.4.24', './sokusetsu.js?v=1.4.24', './plot.js?v=1.4.24', './genba.js?v=1.4.24', './genba-calc.js?v=1.4.24', './zip.js?v=1.4.24', './cclwrite.js?v=1.4.24', './senkei.js?v=1.4.24', './layout.js?v=1.4.24', './proginfo.js?v=1.4.24', './pickxy.js?v=1.4.24'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(cache => cache.addAll(ASSETS.map(path => new Request(new URL(path, self.location.href), { cache: 'reload' }))))
  .then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pocket-calc-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    // オンラインでは新しい画面を取得する。オフラインでは現在の版の画面を使う。
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(e.request, { ignoreSearch: true })) || cache.match('./index.html');
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async cache => (await cache.match(e.request)) || fetch(e.request)));
});
