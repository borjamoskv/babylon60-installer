"""Verify the actual files used by the private Ollama store before starting ERIDU."""

import hashlib
import json
from pathlib import Path

# https://registry.ollama.ai/v2/library/<name>/manifests/<tag>
# Compare ordered descriptors, not JSON whitespace or Ollama's optional "from".
CONFIG = "application/vnd.docker.container.image.v1+json"
IMAGE = "application/vnd.ollama.image."
PINS = {
    "qwen3-vl:4b-instruct": (
        (CONFIG, 206, "a67151e7009487ea73bb4377d878c1e3d89f19c8ae05422d76e86935e3273fa6"),
        (IMAGE + "model", 2497888288, "3a859c4dca6883593e389a08987f04762f2a374d475cabc1538360473a72b1da"),
        (IMAGE + "projector", 839325760, "70ac570fd36b65a64fbb99883c34d5196368c1cf8f63d8402802a34a0ed2b363"),
        (IMAGE + "license", 11355, "7339fa418c9ad3e8e12e74ad0fd26a9cc4be8703f9c110728a992b193be85cb2"),
        (IMAGE + "params", 42, "f6417cb1e26962991f8e875a93f3cb0f92bc9b4955e004881251ccbf934a19d2"),
    ),
    "qwen3-embedding:0.6b": (
        (CONFIG, 266, "9202febed9e2dadac14bca089be90864571336fa9f4375b690a26ed548957fde"),
        (IMAGE + "model", 639150592, "06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439"),
    ),
}


def check_manifest(model, data):
    try:
        if data["schemaVersion"] != 2 or data["mediaType"] != "application/vnd.docker.distribution.manifest.v2+json":
            raise ValueError("unexpected schema")
        entries = [data["config"], *data["layers"]]
        actual = [(entry["mediaType"], entry["size"], entry["digest"]) for entry in entries]
        expected = [(kind, size, "sha256:" + digest) for kind, size, digest in PINS[model]]
    except (TypeError, KeyError, ValueError) as error:
        raise RuntimeError(f"Invalid model manifest: {model}") from error
    if actual != expected:
        raise RuntimeError(f"Unexpected model revision: {model}")


def verify_models(store: Path, models):
    for model in models:
        if model not in PINS:
            raise RuntimeError(f"Unpinned model: {model}")
        name, tag = model.split(":")
        manifest = store / "manifests" / "registry.ollama.ai" / "library" / name / tag
        check_manifest(model, json.loads(manifest.read_bytes()))
        for _, size, digest in PINS[model]:
            blob = store / "blobs" / ("sha256-" + digest)
            if blob.is_symlink() or not blob.is_file() or blob.stat().st_size != size:
                raise RuntimeError(f"Missing or incomplete model file: {model} ({digest})")
            with blob.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                    raise RuntimeError(f"Model SHA-256 mismatch: {model} ({digest})")
        print(f"  [ok] SHA-256 · {model}", flush=True)
