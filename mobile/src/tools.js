export const samples = Object.freeze({
  axiom: 'let id : fn :^1 (x: type 0) -> type 0 = fn :^1 x -> x;\nid UnitType',
  anvil: `fn add(mut a: u64, b: u64) -> u64
where { a > 0, b > 0, a' == a + b }
{
  a += b;
  return a;
}`,
})

// A new worker per run keeps AXIOM declarations local to the submitted program.
// Termination also releases the Rust heap and stops runaway computations.
export async function runTool(name, input) {
  if (!Object.hasOwn(samples, name)) throw new Error('Herramienta desconocida.')
  if (typeof input !== 'string' || !input.trim()) throw new Error('Escribe código para analizar.')
  if (input.length > 32 * 1024) throw new Error('El código supera los 32 KiB.')
  const source = new TextEncoder().encode(input)
  if (source.length > 32 * 1024) throw new Error('El código supera los 32 KiB.')

  const worker = new Worker(new URL('tools/compiler.js', document.baseURI))
  let timer
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('El análisis ha superado los 10 segundos.')), 10000)
      worker.onerror = () => reject(new Error('No se pudo iniciar el analizador local.'))
      worker.onmessage = ({ data }) => data.ok ? resolve(data.text) : reject(new Error(data.text))
      worker.postMessage({ tool: name === 'axiom' ? 0 : 1, source }, [source.buffer])
    })
  } finally {
    clearTimeout(timer)
    worker.terminate()
  }
}
