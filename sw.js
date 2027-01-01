// Hält die App offline verfügbar. Einträge liegen nicht hier, sondern im localStorage.
const PREFIX = 'jahrestracker-';
const CACHE = PREFIX + 'v21';
const COVER = 'jt-cover'; // bleibt über Fassungen hinweg erhalten
const COVER_QUELLEN = /^https:\/\/((upload|thumb)\.wikimedia\.org|static\.tvmaze\.com|covers\.openlibrary\.org)\//;
const FILES = ['./', 'index.html', 'js/app.js', 'css/style.css', 'schrift.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Nur eigene alte Caches löschen: github.io-Seiten eines Kontos teilen sich den Speicher.
  e.waitUntil((async () => {
    const alte = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(alte.map(k => caches.delete(k)));
    await self.clients.claim();
    // Seiten der ersten Fassung laden sich nicht selbst neu, spätere schon (siehe js/app.js).
    if (alte.includes(PREFIX + 'v1'))
      for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
  })());
});

// Nur aus dem Cache antworten, damit nie Dateien zweier Fassungen gemischt werden.
// Eine neue Fassung kommt als Ganzes, sobald sich die Nummer in CACHE ändert.
self.addEventListener('fetch', e => {
  // Cover einmal laden und behalten, damit sie auch offline da sind.
  if (e.request.method === 'GET' && COVER_QUELLEN.test(e.request.url)) {
    e.respondWith(caches.open(COVER).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') e.waitUntil(cache.put(e.request, res.clone()).catch(() => {}));
      return res;
    }));
    return;
  }
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE)
    .then(cache => cache.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
