import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { folder, models, stored } from './storage.js'

const controller = new AbortController()
self.onmessage = async ({data}) => {
  if (data.cancel) return controller.abort()
  try {
    const dir = data.files ? null : await folder()
    let bytes = 0
    for (const file of models[data.key].files) {
      if (data.files) {
        const source = data.files.find(f => f.size === file.size)
        if (!source || data.files.length !== models[data.key].files.length)
          throw Error('Selecciona todos los archivos del modelo con el tamaño original.')
        const digest = sha256.create()
        const chunk = 4 * 1024 * 1024
        for (let i = 0; i < file.size; i += chunk) {
          if (controller.signal.aborted) throw Error()
          const buffer = await source.slice(i,i+chunk).arrayBuffer()
          digest.update(new Uint8Array(buffer))
          bytes += buffer.byteLength
          postMessage({bytes})
        }
        if (bytesToHex(digest.digest()) !== file.hash) throw Error('El SHA-256 del archivo no coincide.')
        continue
      }
      if (await stored(dir, file)) {
        bytes += file.size
        continue
      }
      const target = await dir.getFileHandle(file.hash, {create: true})
      if (!target.createSyncAccessHandle) throw Error('Actualiza el navegador para guardar modelos locales.')
      const writer = await target.createSyncAccessHandle()
      try {
        try { await dir.removeEntry(file.hash + '.ok') } catch (e) { if (e.name !== 'NotFoundError') throw e }
        writer.truncate(0)
        const response = await fetch(file.url, {signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'})
        if (!response.ok) throw Error('Descarga interrumpida en Hugging Face (HTTP ' + response.status + ').')
        const digest = sha256.create()
        const reader = response.body.getReader()
        let offset = 0, last = 0
        for (;;) {
          const {value, done} = await reader.read()
          if (done) break
          if (offset + value.length > file.size) throw Error('El modelo excede el tamaño previsto.')
          let start = 0
          while (start < value.length) {
            const written = writer.write(value.subarray(start), {at: offset})
            if (!written) throw Error('Sin espacio para el modelo tras ' + offset + ' bytes. Libera espacio o usa el modelo ligero.')
            start += written
            offset += written
          }
          digest.update(value)
          if (performance.now() - last > 200) {
            postMessage({bytes: bytes + offset})
            last = performance.now()
          }
        }
        if (offset !== file.size || bytesToHex(digest.digest()) !== file.hash)
          throw Error('El tamaño o SHA-256 del archivo no coincide. Vuelve a descargarlo.')
        writer.flush()
      } catch (e) {
        writer.truncate(0)
        throw e
      } finally {
        writer.close()
      }
      await dir.getFileHandle(file.hash + '.ok', {create: true})
      bytes += file.size
      postMessage({bytes})
    }
    postMessage({done: true})
  } catch (e) {
    const reason = e.name === 'QuotaExceededError' ? 'El navegador no tiene espacio. Usa los archivos del teléfono.' : e.message
    postMessage({error: controller.signal.aborted ? 'Operación cancelada.' : reason})
  }
}
