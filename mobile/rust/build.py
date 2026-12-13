"""Rebuild the offline browser tools from the desktop release's public sources."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "public" / "tools"
TARGET = "wasm32-unknown-unknown"
sys.path.insert(0, str(HERE.parents[1]))
from full import native  # noqa: E402

ANVIL_HASH = "628017c9d9339e8f9f03561d0f6775cc9f7a40f5a60f1505fac2bd7fe914a589"
MAC_URL = f"{native.BASE}/{native.MAC}"
AXIOM_URL = f"https://codeload.github.com/borjamoskv/axiom-0/zip/{native.AXIOM}"


def prepare(cache, work):
    with native.archive(cache / "mac.zip", MAC_URL, native.MAC_HASH) as mac:
        data = mac.read(native.TOOLS + "anvil-inspection-source.zip")
    if hashlib.sha256(data).hexdigest() != ANVIL_HASH:
        raise ValueError("Unexpected Anvil source")
    anvil = work / "anvil"
    with ZipFile(io.BytesIO(data)) as archive:
        archive.extractall(anvil)
    with native.archive(cache / "axiom.zip", AXIOM_URL, native.AXIOM_HASH) as archive:
        archive.extractall(work)
    (work / f"axiom-0-{native.AXIOM}").rename(work / "axiom")
    shutil.copyfile(HERE / "lib.rs", anvil / "src/lib.rs")
    with (anvil / "Cargo.toml").open("a", encoding="utf-8") as manifest:
        manifest.write("""
micro-axiom-0 = { path = "../axiom" }

[lib]
name = "babylon_tools"
crate-type = ["cdylib"]

[profile.release]
opt-level = "s"
lto = true
strip = "symbols"
codegen-units = 1
panic = "abort"
""")
    # AXIOM-0 has no third-party dependencies. Keep all Anvil checksums pinned.
    lock = anvil / "Cargo.lock"
    body = lock.read_text(encoding="utf-8")
    body = body.replace(' "colored",', ' "colored",\n "micro-axiom-0",', 1)
    body += '\n[[package]]\nname = "micro-axiom-0"\nversion = "0.1.0"\n'
    lock.write_text(body, encoding="utf-8")
    return anvil


def notices(packages, rust):
    lines = [
        f"Anvil MIT inspection build from {MAC_URL}",
        f"anvil-inspection-source.zip SHA-256 {ANVIL_HASH}",
        f"AXIOM-0 from {AXIOM_URL}",
        f"Source ZIP SHA-256 {native.AXIOM_HASH}",
        f"Rust standard library: {rust}",
        "Copyright The Rust Project Developers (https://thanks.rust-lang.org)",
        "Distributed under the MIT terms reproduced below.",
        f"https://github.com/rust-lang/rust/blob/{rust.split()[1]}/LICENSE-MIT",
        "Public Cargo dependencies are unmodified. Download their sources below.",
    ]
    for package in sorted(packages, key=lambda p: (p["name"], p["version"])):
        name, version = package["name"], package["version"]
        folder = Path(package["manifest_path"]).parent
        lines.append(f"\n--- {name} {version} ---")
        if package["source"]:
            lines.append(f"https://crates.io/api/v1/crates/{name}/{version}/download")
        license_file = folder / "LICENSE-MIT"
        if not license_file.exists():
            license_file = folder / "LICENSE"
        lines.append(license_file.read_text(encoding="utf-8").strip())
        if (folder / "LICENSE-UNICODE").exists():
            lines.append((folder / "LICENSE-UNICODE").read_text(encoding="utf-8").strip())
    return "\n".join(row.rstrip() for row in "\n".join(lines).splitlines()) + "\n"


def build(cache, work):
    anvil = prepare(cache, work)
    sysroot = subprocess.check_output(["rustc", "--print", "sysroot"], text=True).strip()
    rust = subprocess.check_output(["rustc", "--version"], text=True).strip()
    flags = [
        f"--remap-path-prefix={cache}=/build",
        f"--remap-path-prefix={work}=/src",
        f"--remap-path-prefix={sysroot}=/rust",
        "-Clink-arg=--max-memory=67108864",
    ]
    env = dict(
        os.environ,
        CARGO_HOME=str(cache / "cargo"),
        CARGO_TARGET_DIR=str(cache / "target"),
        CARGO_ENCODED_RUSTFLAGS="\x1f".join(flags),
    )
    subprocess.run(
        ["cargo", "build", "--release", "--lib", "--locked", "--target", TARGET],
        cwd=anvil, env=env, check=True,
    )
    metadata = subprocess.check_output(
        [
            "cargo", "metadata", "--offline", "--locked", "--format-version", "1",
            "--filter-platform", TARGET,
        ],
        cwd=anvil, env=env,
    )
    licenses = notices(json.loads(metadata)["packages"], rust)
    wasm = cache / "target" / TARGET / "release" / "babylon_tools.wasm"
    contents = wasm.read_bytes()
    if any(path.encode() in contents for path in (sysroot, str(cache), str(Path.home()))):
        raise ValueError("Local path in WASM output")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "LICENSES.txt").write_text(licenses, encoding="utf-8")
    (OUT / "babylon-tools.wasm").write_bytes(contents)
    print("babylon-tools.wasm SHA-256", hashlib.sha256(contents).hexdigest())


def build_in_cache(cache):
    # A stable Cargo workspace path permits byte-for-byte repeat builds.
    work = cache / "mobile-compiler-src"
    work.mkdir()
    try:
        build(cache, work)
    finally:
        shutil.rmtree(work)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="Reuse downloaded archives and Cargo cache")
    options = parser.parse_args()
    cache = options.cache.resolve() if options.cache else None
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
        build_in_cache(cache)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            build_in_cache(Path(tmp).resolve())
