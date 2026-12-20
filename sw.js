'use strict';

// 离线缓存版本名，更新任意游戏资源时递增版本号即可刷新手机缓存。
const CACHE_NAME = 'pocket-relax-games-v3';
const PRECACHE_URLS = [
  "./",
  "./app.js",
  "./back-pill.js",
  "./games/01-bubble-film/app.js",
  "./games/01-bubble-film/audio.js",
  "./games/01-bubble-film/engine.js",
  "./games/01-bubble-film/index.html",
  "./games/01-bubble-film/levels.js",
  "./games/01-bubble-film/renderer.js",
  "./games/01-bubble-film/styles.css",
  "./games/10-pottery-wheel/app.js",
  "./games/10-pottery-wheel/audio.js",
  "./games/10-pottery-wheel/engine.js",
  "./games/10-pottery-wheel/index.html",
  "./games/10-pottery-wheel/levels.js",
  "./games/10-pottery-wheel/renderer.js",
  "./games/10-pottery-wheel/styles.css",
  "./games/42-coffee-latte/app.js",
  "./games/42-coffee-latte/audio.js",
  "./games/42-coffee-latte/engine.js",
  "./games/42-coffee-latte/index.html",
  "./games/42-coffee-latte/levels.js",
  "./games/42-coffee-latte/style.css",
  "./games/46-color-pour/app.js",
  "./games/46-color-pour/audio.js",
  "./games/46-color-pour/engine.js",
  "./games/46-color-pour/index.html",
  "./games/46-color-pour/levels.js",
  "./games/46-color-pour/style.css",
  "./games/60-kinetic-sand/app.js",
  "./games/60-kinetic-sand/audio.js",
  "./games/60-kinetic-sand/engine.js",
  "./games/60-kinetic-sand/index.html",
  "./games/60-kinetic-sand/levels.js",
  "./games/60-kinetic-sand/style.css",
  "./games/71-paper-cut/app.js",
  "./games/71-paper-cut/audio.js",
  "./games/71-paper-cut/engine.js",
  "./games/71-paper-cut/index.html",
  "./games/71-paper-cut/levels.js",
  "./games/71-paper-cut/style.css",
  "./games/78-cloud-sculpt/app.js",
  "./games/78-cloud-sculpt/audio.js",
  "./games/78-cloud-sculpt/engine.js",
  "./games/78-cloud-sculpt/index.html",
  "./games/78-cloud-sculpt/levels.js",
  "./games/78-cloud-sculpt/style.css",
  "./games/81-sand-pendulum/app.js",
  "./games/81-sand-pendulum/audio.js",
  "./games/81-sand-pendulum/engine.js",
  "./games/81-sand-pendulum/index.html",
  "./games/81-sand-pendulum/levels.js",
  "./games/81-sand-pendulum/style.css",
  "./games/82-fruit-peel/app.js",
  "./games/82-fruit-peel/audio.js",
  "./games/82-fruit-peel/engine.js",
  "./games/82-fruit-peel/index.html",
  "./games/82-fruit-peel/levels.js",
  "./games/82-fruit-peel/style.css",
  "./games/84-matcha-whisk/app.js",
  "./games/84-matcha-whisk/audio.js",
  "./games/84-matcha-whisk/engine.js",
  "./games/84-matcha-whisk/index.html",
  "./games/84-matcha-whisk/levels.js",
  "./games/84-matcha-whisk/style.css",
  "./games/85-tile-clean/app.js",
  "./games/85-tile-clean/audio.js",
  "./games/85-tile-clean/engine.js",
  "./games/85-tile-clean/index.html",
  "./games/85-tile-clean/levels.js",
  "./games/85-tile-clean/style.css",
  "./games/86-origami-star/app.js",
  "./games/86-origami-star/audio.js",
  "./games/86-origami-star/engine.js",
  "./games/86-origami-star/index.html",
  "./games/86-origami-star/levels.js",
  "./games/86-origami-star/style.css",
  "./games/chroma-pipette-flagship/app.js",
  "./games/chroma-pipette-flagship/audio.js",
  "./games/chroma-pipette-flagship/engine.js",
  "./games/chroma-pipette-flagship/index.html",
  "./games/chroma-pipette-flagship/levels.js",
  "./games/chroma-pipette-flagship/renderer.js",
  "./games/chroma-pipette-flagship/styles.css",
  "./games/chroma-spark-flagship/app.js",
  "./games/chroma-spark-flagship/audio.js",
  "./games/chroma-spark-flagship/engine.js",
  "./games/chroma-spark-flagship/index.html",
  "./games/chroma-spark-flagship/levels.js",
  "./games/chroma-spark-flagship/renderer.js",
  "./games/chroma-spark-flagship/styles.css",
  "./games/mag-snap-flagship/app.js",
  "./games/mag-snap-flagship/audio.js",
  "./games/mag-snap-flagship/engine.js",
  "./games/mag-snap-flagship/index.html",
  "./games/mag-snap-flagship/levels.js",
  "./games/mag-snap-flagship/renderer.js",
  "./games/mag-snap-flagship/styles.css",
  "./games/peel-roll-flagship/app.js",
  "./games/peel-roll-flagship/audio.js",
  "./games/peel-roll-flagship/engine.js",
  "./games/peel-roll-flagship/index.html",
  "./games/peel-roll-flagship/levels.js",
  "./games/peel-roll-flagship/renderer.js",
  "./games/peel-roll-flagship/styles.css",
  "./icon-192.png",
  "./icon-512.png",
  "./icon.svg",
  "./index.html",
  "./manifest.json",
  "./style.css"
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航优先走网络以获取更新，离线时平滑回退到本地缓存。
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  // 静态资源采用缓存优先，后台顺手更新。
  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
