"""Repackage the verified full.3 payloads with this commit's desktop installers.

The native programs and Intel wheels are reused, not compiled here. The four
final archives use sorted entries, fixed modes and timestamps, and ZIP_STORED.
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
BASE = (
    "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3"
)
ARM = "Babylon60-v5.1.0-full-macOS-arm64.zip"
INTEL = "Babylon60-v5.1.0-full-macOS-x86_64.zip"
FULL = "Babylon60-v5.1.0-full-Windows-Linux.zip"
GENESIS = "Babylon60-v5.1.0-Genesis-Windows-Linux.zip"
INPUTS = {
    ARM: "31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea",
    INTEL: "867eaa9267b0cdfe7f3648e339c46ed630545c639cc8173d1f2bbc4d7cdf500f",
    FULL: "690ca89578637d1bc8b4750ba4426b6280396ab017d2ed9589017104fe7d39ee",
    GENESIS: "57a2b6e6d3c0d5c4d6d375e4f5d0431c23b1def6e4598d66737e703816f2d09b",
}
RUNNERS = {
    "windows-amd64": "windows-2022",
    "windows-arm64": "windows-11-arm",
    "linux-amd64": "ubuntu-22.04",
    "linux-arm64": "ubuntu-22.04-arm",
}


def stage_inputs(inputs, stage):
    """Only parse the private copies after verifying all four ZIPs."""
    for name, expected in INPUTS.items():
        local = inputs / name
        target = stage / name
        if local.exists():
            shutil.copyfile(local, target)
        else:
            with urlopen(f"{BASE}/{name}", timeout=120) as response:
                target.write_bytes(response.read(32 * 1024 * 1024))
        if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Unexpected full.3 SHA-256 for {name}")


def assemble(stage):
    # The builders also check each binary and wheel against the repository pins.
    binaries = stage / "binaries"
    native = json.loads((ROOT / "full/native.json").read_bytes())
    with ZipFile(stage / FULL) as source:
        for platform, runner in RUNNERS.items():
            dest = binaries / f"native-{runner}"
            dest.mkdir(parents=True)
            for name in native[platform]:
                (dest / name).write_bytes(
                    source.read(f"distribution/{platform}/{name}")
                )

    pins = json.loads((ROOT / "intel/inputs.json").read_bytes())
    with ZipFile(stage / INTEL) as source:
        for category in ("native", "wheels"):
            dest = stage / category
            dest.mkdir()
            for name in pins[category]:
                folder = "wheels/" if category == "wheels" else "tools/"
                if name == "eridu-infer":
                    folder = ""
                member = f"distribution/macos-x86_64/{folder}{name}"
                (dest / name).write_bytes(source.read(member))

    def run(script, *args):
        # The builders report intermediate hashes. Only print final hashes below.
        subprocess.run(
            [sys.executable, ROOT / script, *args],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    # full/build.py consumes the *original* Genesis and Apple Silicon archives.
    generated = stage / "generated"
    generated.mkdir()
    for name in (ARM, GENESIS):
        shutil.copyfile(stage / name, generated / name)
    run("full/build.py", "--out", generated, "--binaries", binaries)
    run(
        "intel/build.py",
        "--out",
        generated,
        "--source",
        stage / ARM,
        "--native",
        stage / "native",
        "--wheels",
        stage / "wheels",
    )
    run("portable/build.py", "--out", generated, "--source", stage / ARM)
    return generated


def apple_silicon(files, executable):
    # Use the same architecture-aware shell entry points as Intel. Keep the
    # original arm64 runtime and engine settings, including the native paths.
    for name in ("install.sh", "eridu.sh"):
        files[name] = (ROOT / "intel" / name).read_bytes()
        executable.add(name)
    guide = (ROOT / "intel/LEEME.txt").read_text(encoding="utf-8")
    guide = guide.replace("MAC INTEL", "MAC APPLE SILICON").replace(
        "En Intel la inferencia\nse ejecuta en la CPU. ", ""
    )
    if "intel" in guide.lower():
        raise ValueError("Review the Apple Silicon installation instructions")
    files["LEEME.txt"] = guide.encode()
    script = files["scripts/install_full.py"]
    marker = b"        eridu_env = {"
    if script.count(marker) != 1 or script.count(b"distribution/macos-arm64") != 2:
        raise ValueError("Review the Apple Silicon launcher before repackaging")
    files["scripts/model_pins.py"] = (ROOT / "full/model_pins.py").read_bytes()
    files["scripts/install_full.py"] = script.replace(
        marker,
        b"        import runpy\n"
        b'        verifier = runpy.run_path(str(Path(__file__).with_name("model_pins.py")))\n'
        b'        verifier["verify_models"](RUNTIME / "models", (CHAT_MODEL, EMBEDDING_MODEL))\n'
        + marker,
    )


def package(source, output):
    with ZipFile(source) as bundle:
        executable = {
            i.filename for i in bundle.infolist() if i.external_attr >> 16 & 0o111
        }
        files = {name: bundle.read(name) for name in bundle.namelist()}
    if source.name == ARM:
        apple_silicon(files, executable)

    # The runtime's LICENSE is referenced by its own manifests. Retain it and
    # all bundled notices verbatim, alongside the current installer terms.
    for name in ("LICENSE", "NOTICE"):
        files[f"INSTALLER-{name}.txt"] = (
            (ROOT / name).read_text(encoding="utf-8").encode()
        )
    note = (
        "\nEl archivo LICENSE contiene las condiciones del programa BABYLON-60.\n"
        "Para los scripts del instalador, consulta INSTALLER-LICENSE.txt e\n"
        "INSTALLER-NOTICE.txt. Cada componente de terceros conserva su licencia.\n"
    ).encode()
    if source.name in (FULL, GENESIS):
        files["LEEME.txt"] += note.replace(b"\n", b"\r\n")
        files["README.md"] = files["LEEME.txt"]
    else:
        # Keep Unix line endings even on checkouts with core.autocrlf=true.
        for name in ("install.sh", "eridu.sh", "LEEME.txt", "scripts/model_pins.py"):
            files[name] = files[name].replace(b"\r\n", b"\n")
        files["LEEME.txt"] += note

    with ZipFile(output, "w") as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = (0o100755 if name in executable else 0o100644) << 16
            archive.writestr(info, data)


def build(inputs, out):
    if inputs.resolve() == out.resolve():
        raise ValueError("Use separate directories for inputs and release ZIPs")
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out) as temp:
        stage = Path(temp)
        stage_inputs(inputs, stage)
        generated = assemble(stage)
        for name in INPUTS:
            package(generated / name, stage / name)
        for name in sorted(INPUTS):
            digest = hashlib.sha256((stage / name).read_bytes()).hexdigest()
            (stage / name).replace(out / name)
            print(digest, name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, default=Path("inputs"))
    parser.add_argument("--out", type=Path, default=Path("dist/desktop"))
    args = parser.parse_args()
    build(args.inputs, args.out)
