// オフラインでも遊べるよう、本体ファイルを端末にキャッシュする。版番号は公開時に置き換わる
const VER = 'mj-20261212151800';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'js/core.js', 'js/score.js', 'js/game.js', 'js/read.js', 'js/ai.js', 'js/assist.js', 'js/learn.js', 'js/tiles.js', 'js/fx.js', 'js/ui.js', 'css/game.css', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VER).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => { if (e.request.method !== 'GET') return; e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))); });
