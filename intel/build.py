"""Repackage the pinned public Mac release with native Intel programs and wheels."""

import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
BASE = "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-full-macOS-arm64.zip"
ORIGINAL = "31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea"
OUTPUT = "Babylon60-v5.1.0-full-macOS-x86_64.zip"
ARM = "distribution/macos-arm64"
INTEL = "distribution/macos-x86_64"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def build(directory, native, wheels, source):
    directory.mkdir(parents=True, exist_ok=True)
    if source is None:
        source = directory / "mac.zip"
        with urlopen(BASE, timeout=120) as response:
            source.write_bytes(response.read())
    if sha(source.read_bytes()) != ORIGINAL:
        raise ValueError("Unexpected Mac release digest")
    pins = json.loads((HERE / "inputs.json").read_text())
    with ZipFile(source) as bundle:
        executable = {
            i.filename for i in bundle.infolist() if i.external_attr >> 16 & 0o111
        }
        files = {
            f: bundle.read(f) for f in bundle.namelist() if not f.startswith(ARM + "/")
        }
        tools = f"{INTEL}/tools"
        for name in (
            "ANVIL-LICENSE.txt",
            "AXIOM-LICENSE.txt",
            "PROVENANCE.json",
            "anvil-inspection-source.zip",
        ):
            files[f"{tools}/{name}"] = bundle.read(f"{ARM}/tools/{name}")
    for name in ("eridu-infer", "anvil", "micro-axiom-0"):
        data = (native / name).read_bytes()
        if sha(data) != pins["native"][name]:
            raise ValueError(f"Native build digest mismatch for {name}")
        path = (INTEL if name == "eridu-infer" else tools) + "/" + name
        executable.add(path)
        files[path] = data
    hashes = {
        Path(key).name: sha(data)
        for key, data in files.items()
        if key.startswith(tools + "/")
    }
    files[tools + "/SHA256SUMS.json"] = json.dumps(hashes, sort_keys=True).encode()
    files[INTEL + "/eridu-infer.sha256"] = (
        pins["native"]["eridu-infer"] + "\n"
    ).encode()
    requirements = []
    for name, digest in sorted(pins["wheels"].items()):
        data = (wheels / name).read_bytes()
        if sha(data) != digest:
            raise ValueError(f"Wheel input digest mismatch for {name}")
        files[f"{INTEL}/wheels/{name}"] = data
        if name.endswith(".whl"):
            requirements.append(f"./{name} --hash=sha256:{digest}\n")
    if len(requirements) != 2:
        raise ValueError("The Intel release needs both Python wheels")
    files[INTEL + "/wheels/requirements.txt"] = "".join(requirements).encode()
    files["install.sh"] = (HERE / "install.sh").read_bytes()
    files["eridu.sh"] = (HERE / "eridu.sh").read_bytes()
    files["LEEME.txt"] = (HERE / "LEEME.txt").read_bytes()
    executable.update(("install.sh", "eridu.sh"))
    script = files["scripts/install_full.py"]
    if script.count(ARM.encode()) != 2:
        raise ValueError("Review native paths in the macOS launcher")
    script = script.replace(ARM.encode(), INTEL.encode())
    script = script.replace(
        b'"OLLAMA_NO_CLOUD": "1",',
        b'"OLLAMA_NO_CLOUD": "1",\n        "OLLAMA_MAX_LOADED_MODELS": "1",\n        "OLLAMA_CONTEXT_LENGTH": "4096",',
    )
    script = script.replace(
        b'print(f"ERIDU ready at',
        b'print(f"Panel local    http://127.0.0.1:{args.port}/hud", flush=True)\n                print(f"ERIDU ready at',
    )
    marker = b"        eridu_env = {"
    if script.count(marker) != 1:
        raise ValueError("Review model verification point in the macOS launcher")
    files["scripts/model_pins.py"] = (HERE.parent / "full/model_pins.py").read_bytes()
    files["scripts/install_full.py"] = script.replace(
        marker,
        b'        import runpy\n'
        b'        verifier = runpy.run_path(str(Path(__file__).with_name("model_pins.py")))\n'
        b'        verifier["verify_models"](RUNTIME / "models", (CHAT_MODEL, EMBEDDING_MODEL))\n'
        + marker,
    )
    for name in ("README.md", "README_ES.md", "docs/03_guides/guide_full_install.md"):
        files[name] = (
            files[name]
            .replace(b"Apple Silicon", b"Intel")
            .replace(b"un Mac con Intel", b"un Mac Intel")
        )
    package = directory / OUTPUT
    with ZipFile(package, "w") as archive:
        for name, data in sorted(files.items()):
            entry = ZipInfo(name, date_time=(2026, 12, 13, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100755 if name in executable else 0o100644) << 16
            archive.writestr(entry, data)
    checksum = sha(package.read_bytes())
    (directory / (OUTPUT + ".sha256")).write_bytes((checksum + "\n").encode())
    print(checksum, OUTPUT, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("dist"))
    parser.add_argument("--source", type=Path)
    parser.add_argument("--native", type=Path, default=Path("binaries"))
    parser.add_argument("--wheels", type=Path, default=Path("wheels"))
    args = parser.parse_args()
    build(args.out, args.native, args.wheels, args.source)
