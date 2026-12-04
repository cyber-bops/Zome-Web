// Zome's service worker: makes Zome installable and lets it open with a weak
// connection. It caches only the app's own unchanging files (scripts, styles,
// fonts, icons) and one offline page. Pages and anything under /api always
// come from the network, so no balance, receipt or personal detail is ever
// stored on the phone by it.
const VERSION = 'zome-v1'
const OFFLINE = '/offline.html'

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll([OFFLINE, '/icon-192.png'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const unchanging = url =>
  url.origin === self.location.origin &&
  (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/fonts/') ||
   /^\/icon-\d+\.png$/.test(url.pathname) || url.pathname === '/icon.svg')

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // Pages: always the network; the offline page only when there is none.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)))
    return
  }
  // Build files never change under the same name: the cache first.
  if (unchanging(url)) {
    event.respondWith(
      caches.match(request).then(hit => hit || fetch(request).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(request, copy)) }
        return res
      })),
    )
  }
})
