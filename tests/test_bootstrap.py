"""Small offline regression checks for the packaged Bash entry points."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipIf(os.name == "nt", "Bash entry points")
class Bootstrap(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="stage with spaces ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def script(self, name, text):
        path = self.root / name
        path.write_text("#!/bin/bash\n" + text + "\n")
        path.chmod(0o700)

    def test_empty_arguments_and_client(self):
        self.script("install-cortex.sh", 'echo "$# $*"')
        (self.root / "install.sh").write_bytes((ROOT / "full/install.sh").read_bytes())
        for args, result in (([], "0 "), (["--client", "codex"], "2 --client codex")):
            output = subprocess.check_output(
                ["bash", "install.sh", "--profile", "terminal-mcp", *args], cwd=self.root, text=True
            )
            self.assertEqual(output, result + "\n")

    def test_corrupt_uv_archive_does_not_run_uv_or_unpack(self):
        for name in ("pyproject.toml", "uv.lock", "01_KISH_ENGINE/babylon60/install_genesis.py",
                     "01_KISH_ENGINE/babylon60/cli/main_dispatcher.py",
                     "01_KISH_ENGINE/babylon60/mcp/cortex_mcp_server.py",
                     "01_KISH_ENGINE/babylon60/presentation.md"):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
        self.script("uname", "echo Linux x86_64")
        self.script("curl", 'echo bad > "${!#}"')
        self.script("tar", "touch unpacked; exit 1")
        self.script("uv", "touch ran; exit 1")
        if not any((Path(p) / "sha256sum").exists() for p in os.environ["PATH"].split(os.pathsep)):
            self.script("sha256sum", "shasum -a 256 -c -")
        (self.root / "install.sh").write_bytes((ROOT / "portable/install.sh").read_bytes())
        env = dict(os.environ, PATH=str(self.root) + os.pathsep + os.environ["PATH"])
        result = subprocess.run(["bash", "install.sh"], cwd=self.root, env=env, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"uv SHA-256 mismatch", result.stderr)
        self.assertFalse((self.root / "ran").exists())
        self.assertFalse((self.root / "unpacked").exists())
        self.assertFalse(list(self.root.glob(".uv-stage*")))
