// Hält die App offline verfügbar. Einträge liegen nicht hier, sondern im localStorage.
const PREFIX = 'jahrestracker-';
const CACHE = PREFIX + 'v2';
const FILES = ['./', 'index.html', 'js/app.js', 'css/style.css', 'schrift.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Nur eigene alte Caches löschen: github.io-Seiten eines Kontos teilen sich den Speicher.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Nur aus dem Cache antworten, damit nie Dateien zweier Fassungen gemischt werden.
// Eine neue Fassung kommt als Ganzes, sobald sich die Nummer in CACHE ändert.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE)
    .then(cache => cache.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
