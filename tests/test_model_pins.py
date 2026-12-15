import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from full import model_pins as pins


class ModelPins(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Path(temp.name)
        self.model = "demo:1"
        self.manifest = self.store / "manifests/registry.ollama.ai/library/demo/1"
        self.manifest.parent.mkdir(parents=True)
        (self.store / "blobs").mkdir()
        layers = []
        expected = []
        for kind in (pins.CONFIG, pins.IMAGE + "model", pins.IMAGE + "projector"):
            content = kind.encode()
            digest = hashlib.sha256(content).hexdigest()
            self.blob = self.store / "blobs" / ("sha256-" + digest)
            self.blob.write_bytes(content)
            layers.append(dict(mediaType=kind, size=len(content), digest="sha256:" + digest))
            expected.append((kind, len(content), digest))
        self.data = dict(schemaVersion=2, mediaType="application/vnd.docker.distribution.manifest.v2+json",
                         config=layers[0], layers=layers[1:])
        self.manifest.write_text(json.dumps(self.data))
        patcher = patch.dict(pins.PINS, {self.model: tuple(expected)})
        patcher.start()
        self.addCleanup(patcher.stop)

    def verify(self):
        pins.verify_models(self.store, [self.model])

    def test_cached_bytes_are_rechecked(self):
        self.verify()
        self.blob.write_bytes(b"x" * self.blob.stat().st_size)
        with self.assertRaisesRegex(RuntimeError, "SHA-256"):
            self.verify()

    def test_incomplete_projector(self):
        self.blob.unlink()
        with self.assertRaisesRegex(RuntimeError, "incomplete"):
            self.verify()

    def test_changed_manifest(self):
        for layers in ([], self.data["layers"][::-1], self.data["layers"] * 2):
            self.manifest.write_text(json.dumps(dict(self.data, layers=layers)))
            with self.assertRaisesRegex(RuntimeError, "revision"):
                self.verify()

    def test_unknown_model(self):
        with self.assertRaisesRegex(RuntimeError, "Unpinned"):
            pins.verify_models(self.store, ["other:latest"])
