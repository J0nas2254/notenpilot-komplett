/* Notenpilot Service Worker – Offline-first für App-Shell & KI-Modell */
const CACHE = 'notenpilot-v0.10.0'
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './models/basic-pitch/model.json',
  './models/basic-pitch/group1-shard1of1.bin',
  './demo/bach-bwv846-30s.wav',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // externe Requests (z. B. Spotify oEmbed) nicht cachen
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((resp) => {
          if (resp.ok) {
            const clone = resp.clone()
            caches.open(CACHE).then((cache) => cache.put(request, clone))
          }
          return resp
        })
        .catch(() => cached)
      return cached || network
    })
  )
})
