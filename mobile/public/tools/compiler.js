// The module has no imports. User code is only passed into the local Rust parser.
self.onmessage = async ({ data: { tool, source } }) => {
  try {
    const response = await fetch(new URL('babylon-tools.wasm', self.location.href))
    if (!response.ok) throw new Error()
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
    const { memory, b60_capacity, b60_input, b60_run, b60_output } = instance.exports
    if (source.byteLength > b60_capacity()) throw new Error()
    new Uint8Array(memory.buffer, b60_input(), source.byteLength).set(source)
    const length = b60_run(tool, source.byteLength)
    // b60_run can grow memory and invalidate the original ArrayBuffer.
    const result = new Uint8Array(memory.buffer, b60_output(), Math.abs(length))
    self.postMessage({ ok: length > 0, text: new TextDecoder().decode(result) })
  } catch (error) {
    const text = error instanceof WebAssembly.RuntimeError
      ? 'El analizador se detuvo. Prueba con una expresión más sencilla.'
      : 'No se pudo cargar el analizador local. Comprueba la instalación sin conexión.'
    self.postMessage({ ok: false, text })
  }
}
