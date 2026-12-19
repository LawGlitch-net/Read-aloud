const V = 'readaloud-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|cdnjs\.cloudflare\.com)\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.startsWith('readaloud-') && k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);

  if (u.origin === location.origin) {
    const isFresh = r.mode === 'navigate' || u.pathname.endsWith('.html') || u.pathname.endsWith('.webmanifest');
    if (isFresh) {
      e.respondWith(
        fetch(r)
          .then(res => {
            if (res.ok) caches.open(V).then(c => c.put(r, res.clone()));
            return res;
          })
          .catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match('./index.html')))
      );
      return;
    }
    e.respondWith(
      caches.open(V).then(async c => {
        const hit = await c.match(r, { ignoreSearch: true });
        const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  if (CDN.test(r.url)) {
    e.respondWith(
      caches.open(V).then(async c => {
        const hit = await c.match(r);
        if (hit) return hit;
        const res = await fetch(r);
        if (res.ok) c.put(r, res.clone());
        return res;
      })
    );
  }
});
