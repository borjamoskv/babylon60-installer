"""Offline checks for the release packager. Run with python3 release/test_desktop.py."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

if __package__:
    from . import build_desktop as desktop
else:
    import build_desktop as desktop


class DesktopRelease(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="desktop release ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_bad_input_does_not_replace_an_existing_release(self):
        out = self.root / "dist"
        out.mkdir()
        (out / desktop.ARM).write_bytes(b"existing release")
        (self.root / desktop.ARM).write_bytes(b"corrupt")
        with patch.object(desktop, "urlopen") as download:
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                desktop.build(self.root, out)
            download.assert_not_called()
        self.assertEqual((out / desktop.ARM).read_bytes(), b"existing release")
        self.assertEqual(list(out.iterdir()), [out / desktop.ARM])

    def test_apple_silicon_packaging(self):
        source = self.root / desktop.ARM
        with ZipFile(source, "w") as archive:
            archive.writestr("LICENSE", b"upstream license")
            archive.writestr(
                "distribution/macos-arm64/tools/ANVIL-LICENSE.txt", b"third party"
            )
            archive.writestr(
                "scripts/install_full.py",
                b"def install():\n"
                b"    if True:\n"
                b"        # distribution/macos-arm64 distribution/macos-arm64\n"
                b"        eridu_env = {}\n",
            )
        first = self.root / "first.zip"
        second = self.root / "second.zip"
        desktop.package(source, first)
        desktop.package(source, second)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        with ZipFile(first) as bundle:
            self.assertEqual(bundle.read("LICENSE"), b"upstream license")
            self.assertEqual(
                bundle.read("distribution/macos-arm64/tools/ANVIL-LICENSE.txt"),
                b"third party",
            )
            for name in ("LICENSE", "NOTICE"):
                expected = (desktop.ROOT / name).read_text(encoding="utf-8").encode()
                self.assertEqual(bundle.read(f"INSTALLER-{name}.txt"), expected)
            for name in ("install.sh", "eridu.sh"):
                self.assertTrue(bundle.getinfo(name).external_attr >> 16 & 0o111)
                self.assertEqual(
                    bundle.read(name),
                    (desktop.ROOT / "intel" / name)
                    .read_text(encoding="utf-8")
                    .encode(),
                )
            self.assertNotIn(b"intel", bundle.read("LEEME.txt").lower())
            self.assertIn(b"APPLE SILICON", bundle.read("LEEME.txt"))
            self.assertEqual(
                bundle.read("scripts/model_pins.py"),
                (desktop.ROOT / "full/model_pins.py")
                .read_text(encoding="utf-8")
                .encode(),
            )
            launcher = bundle.read("scripts/install_full.py")
            compile(launcher, "scripts/install_full.py", "exec")
            self.assertEqual(launcher.count(b'verifier["verify_models"]'), 1)
            self.assertLess(
                launcher.index(b"verify_models"), launcher.index(b"eridu_env")
            )


if __name__ == "__main__":
    unittest.main()
