# AXIOM-0 and Anvil in the mobile app

The app ships `public/tools/babylon-tools.wasm` with its notices in
`public/tools/LICENSES.txt`. A regular app build uses those files directly.
Analyzing a program needs neither a Rust installation nor a remote compiler.

## Rebuild from source

Run these commands from `mobile/` in a checkout that includes `../full/native.py`.
Use Python 3, Rust with Cargo and the `wasm32-unknown-unknown` target, and Node.js
for testing. The checked-in module was built with rustc 1.97.1.

```sh
python3 -B rust/build.py --cache "$HOME/.cache/babylon60-mobile"
node --test tests/tools.mjs
```

The cache is optional. Reuse its absolute path and the same Rust toolchain for
byte-for-byte comparisons. Without it, each build uses a fresh temporary
directory. The initial build downloads the two pinned public archives from
`../full/native.py` and the crates in Anvil's lockfile. The script verifies both
archives and the nested Anvil source ZIP. It extracts only Anvil's inspection
source from the macOS release. Cargo builds that source and AXIOM-0 with
`--locked` in a disposable workspace. No native macOS executable is used.

## Behavior

- `runTool('axiom', source)` passes one command per line to AXIOM-0's
  `run_repl`. Definitions are shared across lines of that submission. A new
  submission starts a fresh interpreter. The result includes values and types.
- `runTool('anvil', source)` uses the MIT inspection build's parser and static
  type checker. Success returns the pretty-printed JSON AST. Anvil source is
  never executed. The inspection build does not prove the listed invariants.
- Both calls reject with an error on diagnostics. Each call creates a worker,
  loads the local module with zero host imports and terminates the worker after
  completion or a 10-second timeout. Input is capped at 32 KiB of UTF-8,
  formatted output at 512 KiB, and WebAssembly linear memory at 64 MiB.
- The worker writes bytes to the fixed input array obtained via `b60_input`.
  `b60_run` returns the signed byte length at `b60_output`, positive for success
  and negative for a diagnostic. The worker reads memory again after the call
  because WebAssembly may have grown the heap.
