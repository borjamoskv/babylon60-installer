import { Wllama } from '@wllama/wllama'
import main from '@wllama/wllama/esm/wasm/wllama.wasm?url'
import compat from '@wllama/wllama-compat/wasm/wllama.wasm?url'
import { models, folder, stored } from './storage.js'

let engine, current
export async function unload() {
  const previous = engine
  engine = current = undefined
  await previous?.exit()
}

async function load(key, local) {
  if (current === key) return engine
  await unload()
  const dir = local ? null : await folder()
  const files = local || await Promise.all(models[key].files.map(file => stored(dir, file)))
  if (!files.every(Boolean)) throw Error('Descarga primero el modelo.')
  const llama = new Wllama({default: new URL(main, location.href).href}, {suppressNativeLog: true})
  llama.setCompat({wasm: new URL(compat, location.href).href})
  try {
    await llama.loadModel(files, {
      n_threads: 1, n_gpu_layers: 0, n_ctx: 1536, n_batch: 256, n_ubatch: 256,
      warmup: false, image_max_tokens: 256, reasoning: false,
      ...(key === 'embedding' ? {embeddings: true, pooling_type: 'last'} : {})
    })
    engine = llama
    current = key
    return llama
  } catch (error) {
    await llama.exit().catch(() => {})
    throw error
  }
}

export async function answer(key, messages, signal, report, local) {
  const llama = await load(key, local)
  if (signal.aborted) return
  if (key === 'embedding') {
    const result = await llama.createEmbedding({input: messages.at(-1).content})
    report(JSON.stringify(result.data[0].embedding))
    return
  }
  await llama.createChatCompletion({
    messages: [{role: 'system', content: 'Eres ERIDU. Responde en español, de forma breve y precisa.'}, ...messages],
    max_tokens: 256, temperature: 0.25, stream: true, abortSignal: signal,
    chat_template_kwargs: {enable_thinking: false},
    onData: chunk => {
      const delta = chunk.choices[0]?.delta.content
      if (delta) report(delta)
    }
  })
}
