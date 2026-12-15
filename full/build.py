"""Assemble the four native toolsets, public CORTEX distribution and launchers."""

import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo

from native import HERE, MAC, MAC_HASH, BASE, TOOLS, archive, digest

OUTPUT = "Babylon60-v5.1.0-full-Windows-Linux.zip"
RUNNERS = {
    "windows-amd64": "windows-2022",
    "windows-arm64": "windows-11-arm",
    "linux-amd64": "ubuntu-22.04",
    "linux-arm64": "ubuntu-22.04-arm",
}
TERMINAL = "Babylon60-v5.1.0-Genesis-Windows-Linux.zip"
TERMINAL_SHA = "57a2b6e6d3c0d5c4d6d375e4f5d0431c23b1def6e4598d66737e703816f2d09b"


def build(out, binaries):
    out.mkdir(exist_ok=True, parents=True)
    with archive(out / TERMINAL, f"{BASE}/{TERMINAL}", TERMINAL_SHA) as portable:
        files = {f: portable.read(f) for f in portable.namelist()}
    for name in ("sh", "ps1"):
        # The pinned Genesis ZIP supplies the payload, not the current bootstrap.
        del files[f"install.{name}"]
        data = (HERE.parent / "portable" / f"install.{name}").read_bytes().replace(b"\r\n", b"\n")
        files[f"install-cortex.{name}"] = data if name == "sh" else data.replace(b"\n", b"\r\n")
    with archive(out / MAC, f"{BASE}/{MAC}", MAC_HASH) as mac:
        files["scripts/sharur_inventory.py"] = mac.read("scripts/sharur_inventory.py")
        for filename in (
            "ANVIL-LICENSE.txt",
            "AXIOM-LICENSE.txt",
            "PROVENANCE.json",
            "anvil-inspection-source.zip",
        ):
            files["distribution/" + filename] = mac.read(TOOLS + filename)
    for name in (
        "install.sh",
        "install.ps1",
        "Instalar-Windows.cmd",
        "eridu.sh",
        "ERIDU-Windows.cmd",
        "LEEME.txt",
        "install_full.py",
        "model_pins.py",
    ):
        data = (HERE / name).read_bytes().replace(b"\r\n", b"\n")
        if name.endswith((".cmd", ".ps1", ".txt")):
            data = data.replace(b"\n", b"\r\n")
        files["scripts/" + name if name.endswith(".py") else name] = data
    files["README.md"] = files["LEEME.txt"]
    manifest = json.loads((HERE / "native.json").read_text(encoding="utf-8"))
    for platform, os_name in RUNNERS.items():
        folder = binaries / ("native-" + os_name)
        hashes = manifest[platform]
        if len(hashes) != 3:
            raise ValueError(f"Missing native files for {platform}")
        for name, expected in hashes.items():
            path = folder / name
            if digest(path) != expected:
                raise ValueError(f"Unexpected digest for {platform}/{name}")
            files[f"distribution/{platform}/{name}"] = path.read_bytes()
        files[f"distribution/{platform}/SHA256SUMS.json"] = json.dumps(
            hashes, sort_keys=True
        ).encode()
    package = out / OUTPUT
    with ZipFile(package, "w") as bundle:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, date_time=(2026, 12, 13, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if name.endswith(".sh") else 0o100644) << 16
            bundle.writestr(info, data)
    checksum = hashlib.sha256(package.read_bytes()).hexdigest()
    (out / (OUTPUT + ".sha256")).write_bytes((checksum + "\n").encode())
    print(checksum, package.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("dist"))
    parser.add_argument("--binaries", type=Path, default=Path("binaries"))
    args = parser.parse_args()
    build(args.out, args.binaries)
