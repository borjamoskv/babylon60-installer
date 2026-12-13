#!/usr/bin/env bash
# Build the two locked packages without x86_64 macOS wheels on PyPI.
set -euo pipefail
test "$(uname -sm)" = "Darwin x86_64"
export MACOSX_DEPLOYMENT_TARGET=14.0
export ARCHFLAGS="-arch x86_64"
export OPENSSL_STATIC=1
OPENSSL_DIR=$(brew --prefix openssl@3)
export OPENSSL_DIR
test -f "$OPENSSL_DIR/lib/libcrypto.a"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
out="$PWD/dist/wheels"
mkdir -p "$out"
cd "$work"
curl -q --proto '=https' -fsSL --retry 3 https://github.com/astral-sh/uv/releases/download/0.12.0/uv-x86_64-apple-darwin.tar.gz -o uv.tar.gz
echo 'd41593beaefc54bab7d062af0ef6ca093bfb81d001d58ebbef39e44423f9c496  uv.tar.gz' | shasum -a 256 -c -
tar -xzf uv.tar.gz uv-x86_64-apple-darwin/uv
./uv-x86_64-apple-darwin/uv venv --managed-python --python 3.12 --seed .venv
curl -q --proto '=https' -fsSL --retry 3 https://files.pythonhosted.org/packages/df/61/be007e3421969a4a318b486e4eaf4205872bbc1baf063ea7e679f74015cf/cbor2-6.3.0.tar.gz -o cbor2-6.3.0.tar.gz
curl -q --proto '=https' -fsSL --retry 3 https://files.pythonhosted.org/packages/9d/af/182eb91b0df3fe75c4d9f26fe70684569566745f6ba7e5c9c73a862c5252/cryptography-50.0.2.tar.gz -o cryptography-50.0.2.tar.gz
echo 'fd4d6b3533e966eec3fb33ce0f17e925fc09b512500ab7770867ebec7d7d5dc1  cbor2-6.3.0.tar.gz' | shasum -a 256 -c -
echo '7b46165bb56eb4704e2eaaf86f3c940d19154535d9b0ca7d6d590b04060e00d5  cryptography-50.0.2.tar.gz' | shasum -a 256 -c -
.venv/bin/python -m pip wheel --no-deps --wheel-dir "$out" ./cbor2-6.3.0.tar.gz ./cryptography-50.0.2.tar.gz
.venv/bin/python -m pip install "$out"/*.whl
.venv/bin/python -I - <<'PY'
import cbor2
from cryptography.hazmat.backends.openssl.backend import backend
from cryptography.hazmat.primitives import hashes
assert cbor2.loads(cbor2.dumps({"ok": True})) == {"ok": True}
print(backend.openssl_version_text())
assert len(hashes.Hash(hashes.SHA256()).finalize()) == 32
PY
for wheel in "$out"/*.whl; do
    unzip -q "$wheel" -d check
done
# LC_ID_DYLIB is a module's own install name, not a loaded dependency.
for module in check/cbor2/*.so check/cryptography/hazmat/bindings/*.so; do
    lipo "$module" -verify_arch x86_64
    otool -l "$module" | awk '
        $1 == "cmd" { load = ($2 ~ /^LC_(LOAD|LOAD_WEAK|REEXPORT|LOAD_UPWARD)_DYLIB$/) }
        load && $1 == "name" {
            print $2
            if ($2 !~ /^\/(usr\/lib|System\/Library)\//) exit 1
        }'
done
cp "$OPENSSL_DIR/LICENSE.txt" "$out/OPENSSL-LICENSE.txt"
cd "$out"
shasum -a 256 ./*.whl OPENSSL-LICENSE.txt
