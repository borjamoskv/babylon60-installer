const vision = 'Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/1cd86afb9a95c410a6038ab3b40d8b578c892266/'
const file = (path, size, hash) => ({ url: 'https://huggingface.co/' + path, size, hash })
export const models = {
  compact: {
    name: 'Qwen3 · 0,6B',
    description: 'Chat ligero para empezar.',
    files: [file('unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf',
      396705472, 'ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a')]
  },
  vision: {
    name: 'Qwen3-VL · 4B Instruct',
    description: 'Texto e imágenes. Requiere mucha RAM.',
    files: [
      file(vision + 'Qwen3VL-4B-Instruct-Q4_K_M.gguf', 2497281664, '66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a'),
      file(vision + 'mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf', 453974304, '30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d')
    ]
  },
  embedding: {
    name: 'Qwen3 Embedding · 0,6B',
    description: 'Convierte texto en un vector local.',
    files: [file('Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf',
      639150592, '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439')]
  }
}

export const sizeOf = key => models[key].files.reduce((sum, f) => sum + f.size, 0)
export async function folder() {
  if (!navigator.storage?.getDirectory)
    throw Error('ERIDU necesita archivos privados del navegador (OPFS). Actualiza el navegador y sal del modo privado.')
  return (await navigator.storage.getDirectory()).getDirectoryHandle('babylon60-models-v1', {create: true})
}

export async function stored(dir, file) {
  try {
    const blob = await (await dir.getFileHandle(file.hash)).getFile()
    // Only the worker creates this marker, after hashing and closing the entire file.
    await dir.getFileHandle(file.hash + '.ok')
    if (blob.size === file.size) return blob
  } catch (e) {
    if (e.name !== 'NotFoundError') throw e
  }
}

export async function ready(key) {
  const dir = await folder()
  for (const file of models[key].files) if (!await stored(dir, file)) return false
  return true
}

export async function remove(key) {
  const dir = await folder()
  for (const {hash} of models[key].files) {
    for (const name of [hash + '.ok', hash]) {
      try { await dir.removeEntry(name) } catch (e) { if (e.name !== 'NotFoundError') throw e }
    }
  }
}
