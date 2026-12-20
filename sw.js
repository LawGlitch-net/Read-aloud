/**
 * Readaloud Service Worker (v6)
 * Provides full offline support for the app shell, CDN libraries (kokoro-js,
 * transformers.js, ONNX Runtime WASM), and Hugging Face model weights.
 */

const CACHE_NAME = 'readaloud-v11';
const MODEL_CACHE = 'readaloud-models-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

const CDN_ALLOW = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|cdnjs\.cloudflare\.com)\//;
const MODEL_ALLOW = /^https:\/\/(huggingface\.co|hf-mirror\.com|cdn-lfs\.huggingface\.co|cdn-lfs-us-1\.huggingface\.co)\//;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL))
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith('readaloud-') && k !== CACHE_NAME && k !== MODEL_CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1. Same-origin app shell: network-first for HTML/manifest, stale-while-revalidate for assets
  if (url.origin === self.location.origin) {
    const isFresh = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('.webmanifest');
    if (isFresh) {
      event.respondWith(
        fetch(req)
          .then(res => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then(c => c.put(req, copy));
            }
            return res;
          })
          .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html')))
      );
      return;
    }

    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const hit = await cache.match(req, { ignoreSearch: true });
        const net = fetch(req).then(res => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // 2. CDN libraries & WASM binaries: cache-first for offline reliability
  if (CDN_ALLOW.test(req.url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // 3. Hugging Face model weights & configs: cache-first in dedicated model cache
  if (MODEL_ALLOW.test(req.url)) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
  }
});
