"""Build the release's HTTP profile and inspection tools from fixed public inputs."""

import argparse
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
BASE = (
    "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3"
)
MAC = "Babylon60-v5.1.0-full-macOS-arm64.zip"
MAC_HASH = "31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea"
AXIOM = "5cfffafd590f2be901c2403322882241f6d9e861"
AXIOM_HASH = "be48fa419394caf226397d5e283fb26b1a6d783212ca78a0824c179f6ed5f64a"
TOOLS = "distribution/macos-arm64/tools/"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def archive(path, url, expected):
    if not path.exists():
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    if digest(path) != expected:
        raise ValueError(f"Unexpected digest of {path.name}")
    return ZipFile(path)


def prepare_http(mac, eridu, src):
    # Keep the actual server, HUD, causal gate, telemetry and SharedManifest.
    # The installed port on Mac also returns before starting the Unix socket.
    crate = "crates/eridu-infer/"
    for name in ("gate", "server", "auth", "types", "hud", "uma", "gguf"):
        (src / f"{name}.rs").write_bytes(mac.read(f"{crate}src/{name}.rs"))
    for name in ("manifest", "shared_manifest_core", "seqlock"):
        (src / f"{name}.rs").write_bytes(mac.read(f"src/{name}.rs"))
    ipc = mac.read(crate + "src/ipc.rs")
    start = ipc.index(b"/// Consistent in-process snapshots")
    end = ipc.index(b"pub const MAX_UDS_CONNECTIONS")
    (src / "ipc.rs").write_bytes(ipc[start:end])
    lib = mac.read(crate + "src/lib.rs")
    (src / "lib.rs").write_bytes(
        b"extern crate self as babylon60;\npub mod manifest;\npub mod seqlock;\n"
        + lib[lib.index(b"pub mod auth;") :]
    )
    shutil.copyfile(HERE / "main.rs", src / "main.rs")
    cargo = mac.read(crate + "Cargo.toml").decode().splitlines()
    manifest = "\n".join(line for line in cargo if not line.startswith("babylon60 ="))
    manifest = manifest.replace("version.workspace = true", 'version = "5.1.0"')
    manifest = manifest.replace("../../LICENSE", "LICENSE")
    (eridu / "Cargo.toml").write_text(manifest + "\n", encoding="utf-8")
    (eridu / "LICENSE").write_bytes(mac.read("LICENSE"))
    lock = HERE / "Cargo.lock"
    (eridu / "Cargo.lock").write_bytes(
        lock.read_bytes() if lock.exists() else mac.read("Cargo.lock")
    )


def prepare(directory):
    eridu = directory / "eridu"
    src = eridu / "src"
    src.mkdir(parents=True, exist_ok=True)
    with archive(directory / "mac.zip", f"{BASE}/{MAC}", MAC_HASH) as mac:
        if sys.platform == "darwin":
            # Use the complete macOS crate including its native Unix IPC support.
            mac.extractall(eridu)
        else:
            prepare_http(mac, eridu, src)
        with ZipFile(
            io.BytesIO(mac.read(TOOLS + "anvil-inspection-source.zip"))
        ) as anvil:
            anvil.extractall(directory / "anvil")
    url = f"https://codeload.github.com/borjamoskv/axiom-0/zip/{AXIOM}"
    with archive(directory / "axiom.zip", url, AXIOM_HASH) as axiom:
        axiom.extractall(directory)


def compile_native(directory, out):
    out.mkdir(parents=True, exist_ok=True)
    sums = {}
    for folder, name in (
        ("eridu", "eridu-infer"),
        ("anvil", "anvil"),
        (f"axiom-0-{AXIOM}", "micro-axiom-0"),
    ):
        project = directory / folder
        selection = (
            ["-p", "eridu-infer"]
            if folder == "eridu" and sys.platform == "darwin"
            else []
        )
        if folder == "eridu":
            subprocess.run(
                ["cargo", "test", "--locked", "--release", *selection, "--lib"],
                cwd=project,
                check=True,
            )
        subprocess.run(
            ["cargo", "build", "--release", "--locked", *selection, "--bin", name],
            cwd=project,
            check=True,
        )
        binary = name + (".exe" if os.name == "nt" else "")
        shutil.copyfile(project / "target/release" / binary, out / binary)
        sums[binary] = digest(out / binary)
    print(json.dumps(sums, sort_keys=True))
    (out / "SHA256SUMS.json").write_text(
        json.dumps(sums, sort_keys=True), encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--work", type=Path, default=Path("dist"))
    parser.add_argument("--prepare-only", action="store_true")
    args = parser.parse_args()
    prepare(args.work)
    if not args.prepare_only:
        compile_native(args.work, args.work / "native")
