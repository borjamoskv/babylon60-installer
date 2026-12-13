"""Rebuild the terminal installer from the fixed, public 5.1.0 release."""

import argparse
import hashlib
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
BASE = (
    "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3"
)
SOURCE = "Babylon60-v5.1.0-full-macOS-arm64.zip"
SHA256 = "31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea"
OUTPUT = "Babylon60-v5.1.0-Genesis-Windows-Linux.zip"
TREES = ("01_KISH_ENGINE/babylon60/", "02_EDIN_SWARMS/agents_archi/", ".agents/skills/")
FILES = (
    "LICENSE",
    "pyproject.toml",
    "uv.lock",
    "babylon.toml",
    "SECURITY.md",
    "docs/COMMERCIAL_LICENSE.md",
    "docs/skills-lock.json",
    "docs/skills.json",
    "docs/03_guides/USER_GUIDE.md",
    "tests/test_install_genesis.py",
)


def build(directory, source=None):
    directory.mkdir(exist_ok=True, parents=True)
    if source is None:
        source = directory / SOURCE
        with urlopen(f"{BASE}/{SOURCE}", timeout=90) as response:
            source.write_bytes(response.read())
    if hashlib.sha256(source.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected source digest")
    with ZipFile(source) as bundle:
        files = {name: bundle.read(name) for name in FILES}
        for name in bundle.namelist():
            if name.startswith(TREES) and not name.endswith("/"):
                files[name] = bundle.read(name)
    for name in ("install.sh", "install.ps1", "Instalar-Windows.cmd", "LEEME.txt"):
        data = (HERE / name).read_bytes().replace(b"\r\n", b"\n")
        files[name] = data if name.endswith(".sh") else data.replace(b"\n", b"\r\n")
    files["README.md"] = files["LEEME.txt"]
    path = directory / OUTPUT
    # Fixed timestamps, attributes and stored bytes give both platforms the same digest.
    with ZipFile(path, "w") as archive:
        for name, data in sorted(files.items()):
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (0o100755 if name == "install.sh" else 0o100644) << 16
            archive.writestr(entry, data)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    (directory / (OUTPUT + ".sha256")).write_bytes((digest + "\n").encode())
    print(digest, path.name, flush=True)
    return path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--out", type=Path, default=Path("dist"))
    args = parser.parse_args()
    build(args.out, args.source)
