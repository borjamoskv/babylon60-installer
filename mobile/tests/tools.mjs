import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { Script } from 'node:vm'
import { runTool, samples } from '../src/tools.js'

const publicDir = new URL('../public/', import.meta.url)
const wasm = await readFile(new URL('tools/babylon-tools.wasm', publicDir))
const compiler = new Script(await readFile(new URL('tools/compiler.js', publicDir), 'utf8'))
let active = 0

// Execute the shipped worker without a browser. Only its local WASM file is
// available to fetch; every call still instantiates the actual Rust module.
globalThis.document = { baseURI: 'https://example.invalid/mobile/' }
globalThis.Worker = class {
  constructor(url) {
    assert.equal(url.href, document.baseURI + 'tools/compiler.js')
    this.scope = { location: url, postMessage: (data) => this.onmessage({ data }) }
    compiler.runInNewContext({
      self: this.scope, WebAssembly, URL, Uint8Array, TextDecoder,
      fetch: async (target) => {
        assert.equal(target.href, document.baseURI + 'tools/babylon-tools.wasm')
        return new Response(wasm)
      },
    })
    active++
  }
  postMessage(data, transfer) {
    this.scope.onmessage({ data: structuredClone(data, { transfer }) }).catch(() => this.onerror())
  }
  terminate() { active-- }
}

test('standalone module with bounded memory', async () => {
  const module = await WebAssembly.compile(wasm)
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const { exports } = await WebAssembly.instantiate(module)
  assert.equal(exports.b60_capacity(), 32768)
  assert.ok(exports.b60_run(0, 32769) < 0)
  assert.throws(() => exports.memory.grow(1024), RangeError)
})

test('AXIOM-0 evaluates dependent functions and starts fresh each run', async () => {
  const result = await runTool('axiom', samples.axiom)
  assert.match(result, /id defined\./)
  assert.match(result, /Val: UnitType\n    Typ: Universe\(0\)$/)
  await assert.rejects(runTool('axiom', 'id UnitType'), /error/i)
  await assert.rejects(runTool('axiom', 'let a : UnitType = type 0;'), /TypeMismatch/)
  assert.match(await runTool('axiom', 'type 1'), /Typ: Universe\(2\)/)
  assert.equal(active, 0)
})

test('Anvil checks types and preserves the parsed constraints', async () => {
  const ast = JSON.parse(await runTool('anvil', samples.anvil))
  const fn = ast.items[0].Function
  assert.equal(fn.name, 'add')
  assert.equal(fn.return_type, 'U64')
  assert.equal(fn.params[0].is_mut, true)
  assert.equal(fn.invariants.length, 3)
  await assert.rejects(runTool('anvil', 'fn ???'), /error|expected/i)
  await assert.rejects(runTool('anvil', 'fn bad(a: u64) -> u64 { return true; }'), /bool/)
  await assert.rejects(runTool('anvil', 'fn bad() -> u64 { return missing; }'), /undefined variable/)
  assert.equal(active, 0)
})

test('invalid inputs never start a worker', async () => {
  await assert.rejects(runTool('toString', 'type 0'), /desconocida/)
  await assert.rejects(runTool('anvil', '  '), /Escribe/)
  await assert.rejects(runTool('axiom', 'ñ'.repeat(16385)), /32 KiB/)
  assert.equal(active, 0)
})
