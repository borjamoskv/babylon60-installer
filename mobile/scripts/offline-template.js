const prefix = 'babylon60:' + self.registration.scope + ':'
const cache = prefix + '__REVISION__'
const assets = __FILES__
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const store = await caches.open(cache)
    // Keep at most one WebAssembly download in memory. Some mobile browsers
    // fail to spool large response bodies to their temporary blob storage.
    for (const path of assets) {
      const url = new URL(path, self.registration.scope)
      const response = await fetch(url, {cache:'reload'})
      if (!response.ok) throw Error('HTTP ' + response.status + ' · ' + path)
      if (path.endsWith('.wasm')) {
        const headers = new Headers({'Content-Type':'application/wasm'})
        await store.put(url, new Response(await response.arrayBuffer(), {headers}))
      } else {
        await store.put(url, response)
      }
    }
  })())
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
  const url = new URL(request.url)
  let path = url.pathname.slice(new URL(self.registration.scope).pathname.length)
  if (!path || path.endsWith('/')) path += 'index.html'
  if (!assets.includes(path)) return
  event.respondWith(caches.open(cache).then(async store =>
    (await store.match(new URL(path, self.registration.scope))) || fetch(request)))
})
