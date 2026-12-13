const prefix = 'babylon60:' + self.registration.scope + ':'
const cache = prefix + '__REVISION__'
const assets = __FILES__
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cache).then(store => store.addAll(assets.map(path =>
    new Request(new URL(path, self.registration.scope), {cache: 'reload'})))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cache) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const path = request.mode === 'navigate' ? 'index.html' : request.url.slice(self.registration.scope.length)
  if (!assets.includes(path)) return
  event.respondWith(caches.open(cache).then(async store =>
    (await store.match(new URL(path, self.registration.scope))) || fetch(request)))
})
