export * from './storage.js'

export function download(key, progress, signal, files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./download.worker.js', import.meta.url), {type: 'module'})
    const stop = () => worker.postMessage({cancel: true})
    function finish(error) {
      worker.terminate()
      signal.removeEventListener('abort', stop)
      if (error) reject(Error(error))
      else resolve()
    }
    worker.onmessage = ({data}) => {
      if ('bytes' in data) progress(data.bytes)
      else finish(data.error)
    }
    worker.onerror = event => finish(event.message || 'El navegador cerró la descarga.')
    signal.addEventListener('abort', stop)
    worker.postMessage({key, files})
  })
}
