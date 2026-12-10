// 419 Saigon: service worker. Lets the game install as an app and open faster the second time.
// The page itself is always fetched fresh (falls back to cache only offline); three.js, images and logos are
// served from cache and refreshed in the background. Live traffic (socket.io, /health, /eco, owner pages) is never touched.
const V = 'v1', STATIC = '419-static-' + V;
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('419-') && k !== STATIC && k !== '419-page').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /^\/(socket\.io|health|eco|owner|admin|api)/.test(u.pathname)) return;
  if (r.mode === 'navigate') {   // the page: network first, so every visit gets the newest build
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open('419-page').then(k => k.put('/', c)); return res; }).catch(() => caches.match('/')));
    return;
  }
  if (/\.(js|png|jpg|jpeg|webp|svg|webmanifest|json|mp3|ogg)$/.test(u.pathname)) {   // assets: cache, refreshed in background
    e.respondWith(caches.open(STATIC).then(k => k.match(r).then(hit => { const net = fetch(r).then(res => { if (res.ok) k.put(r, res.clone()); return res; }).catch(() => hit); return hit || net; })));
  }
});
