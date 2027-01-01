// ShelfCat Mobile Companion 超軽量 Service Worker（静的アセットのみキャッシュ・外部送信ゼロ）
var CACHE_NAME = 'shelfcat-mobile-v1';
var ASSETS = [
  './mobile.html',
  './mobile.webmanifest',
  './mobile-cloud.js',
  './style.css',
  './lang.js',
  './cat-cheer.webp',
  './mobile-icon-128.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k !== CACHE_NAME ? caches.delete(k) : Promise.resolve();
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // ネットワーク優先・オフライン時キャッシュフォールバック
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req);
    })
  );
});
