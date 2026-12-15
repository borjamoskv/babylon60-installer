"""Install and run the BABYLON-60 local inference stack on Windows and Linux."""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import math
import os
import platform
import runpy
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".babylon-runtime"
WINDOWS = os.name == "nt"
BIN = ROOT / ".venv" / ("Scripts" if WINDOWS else "bin")
EXE = ".exe" if WINDOWS else ""
OLLAMA_VERSION = "0.32.14"
ARCHIVES = {
    "linux-amd64": "c620917a71e146ab3a7f893084f066069c4c65d144ef8379a91c3cbe8b27de8f",
    "linux-arm64": "7802b739fbdc74df556600f1619f86457b69dce913301cf2d91f7f9d7f7a41b8",
    "windows-amd64": "5ae5bca5f0d297f5e35665e01db399a69a8eac3f8fad89cd9d2531fd495c9457",
    "windows-arm64": "821cdc689f3bb750ab3192fa96189676f8db0eda51e8d01b837ea7581474e1de",
}
CHAT_MODEL = "qwen3-vl:4b-instruct"
EMBEDDING_MODEL = "qwen3-embedding:0.6b"
LOOPBACK = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def host():
    machine = platform.machine().lower()
    if WINDOWS:
        # Windows 11 ARM may be running a 64-bit x86 interpreter.
        import ctypes

        process = ctypes.c_ushort()
        native = ctypes.c_ushort()
        kernel = ctypes.windll.kernel32
        if kernel.IsWow64Process2(
            kernel.GetCurrentProcess(), ctypes.byref(process), ctypes.byref(native)
        ):
            machine = {0xAA64: "arm64", 0x8664: "amd64"}.get(native.value, machine)
    arch = {"aarch64": "arm64", "x86_64": "amd64"}.get(machine, machine)
    return platform.system().lower() + "-" + arch


TARGET = host()
ERIDU = RUNTIME / ("eridu-infer" + EXE)
ENGINE = RUNTIME / f"ollama-{OLLAMA_VERSION}-{TARGET}"
OLLAMA = ENGINE / ("ollama.exe" if WINDOWS else "bin/ollama")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install_engine():
    if OLLAMA.is_file():
        return
    suffix = ".zip" if WINDOWS else ".tar.zst"
    name = f"ollama-{TARGET}{suffix}"
    url = f"https://github.com/ollama/ollama/releases/download/v{OLLAMA_VERSION}/{name}"
    if not WINDOWS and not shutil.which("zstd"):
        raise RuntimeError(
            "Instala zstd con el gestor de paquetes de tu sistema y vuelve a ejecutar el instalador."
        )
    with tempfile.TemporaryDirectory(dir=RUNTIME) as temp:
        stage = Path(temp)
        archive = stage / name
        print(f"  ERIDU  /  Ollama {OLLAMA_VERSION} · {TARGET}", flush=True)
        for attempt in range(3):
            try:
                with (
                    urllib.request.urlopen(url, timeout=120) as response,
                    archive.open("wb") as target,
                ):
                    total = int(response.headers.get("Content-Length", 0))
                    last = -1
                    while block := response.read(1024 * 1024):
                        target.write(block)
                        percent = int(target.tell() * 100 / total) if total else 0
                        if percent // 10 > last:
                            print(
                                f"    Motor local   {percent:3}%   {target.tell() // 1_000_000} MB",
                                flush=True,
                            )
                            last = percent // 10
                if digest(archive) != ARCHIVES[TARGET]:
                    raise RuntimeError("Ollama SHA-256 mismatch")
                break
            except OSError:
                if attempt == 2:
                    raise
                time.sleep(2**attempt)
        unpack = stage / "unpacked"
        unpack.mkdir()
        if WINDOWS:
            with zipfile.ZipFile(archive) as package:
                package.extractall(unpack)
        else:
            subprocess.run(["tar", "--zstd", "-xf", archive, "-C", unpack], check=True)
        if not (unpack / OLLAMA.relative_to(ENGINE)).is_file():
            raise RuntimeError("Ollama archive did not contain the executable")
        unpack.rename(ENGINE)


@contextlib.contextmanager
def install_lock():
    RUNTIME.mkdir(exist_ok=True, mode=0o700)
    with (RUNTIME / "install.lock").open("a+b") as lock:
        if WINDOWS:
            import msvcrt

            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def request(
    port: int, endpoint: str, payload: dict | None = None, timeout: int = 5
) -> dict:
    data = None if payload is None else json.dumps(payload).encode()
    message = urllib.request.Request(
        f"http://127.0.0.1:{port}{endpoint}",
        data=data,
        headers={"Content-Type": "application/json"},
    )
    with LOOPBACK.open(message, timeout=timeout) as response:
        return json.load(response)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_ready(process: subprocess.Popen, port: int, endpoint: str) -> None:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(
                f"{process.args[0]} exited with code {process.returncode}"
            )
        try:
            request(port, endpoint, timeout=1)
        except (OSError, ValueError):
            time.sleep(0.2)
            continue
        if process.poll() is None:
            return
    raise RuntimeError(f"{process.args[0]} did not become ready on 127.0.0.1:{port}")


@contextlib.contextmanager
def child(args, env, log):
    with log.open("ab") as stream:
        flags = (
            {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
            if WINDOWS
            else {"start_new_session": True}
        )
        process = subprocess.Popen(
            args, env=env, stdout=stream, stderr=subprocess.STDOUT, **flags
        )
        try:
            yield process
        finally:
            if process.poll() is None:
                if WINDOWS:
                    subprocess.run(
                        [
                            Path(os.environ["SystemRoot"]) / "System32/taskkill.exe",
                            "/T",
                            "/F",
                            "/PID",
                            str(process.pid),
                        ],
                        stdout=subprocess.DEVNULL,
                        check=False,
                    )
                else:
                    with contextlib.suppress(ProcessLookupError):
                        os.killpg(process.pid, signal.SIGTERM)
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def pull(port, model):
    print(f"  ERIDU  /  {model}", flush=True)
    for attempt in range(3):
        try:
            message = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/pull",
                data=json.dumps({"model": model, "stream": True}).encode(),
                headers={"Content-Type": "application/json"},
            )
            with LOOPBACK.open(message, timeout=300) as response:
                last = -1
                for line in response:
                    event = json.loads(line)
                    if "error" in event:
                        raise RuntimeError(event["error"])
                    if event.get("status") == "success":
                        return
                    if event.get("total", 0) > 50_000_000:
                        progress = int(100 * event.get("completed", 0) / event["total"])
                        if progress // 10 > last:
                            print(f"    {model}   {progress:3}%", flush=True)
                            last = progress // 10
                raise RuntimeError("Incomplete model download")
        except (OSError, RuntimeError) as error:
            print(f"    {model} · {error}", flush=True)
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


def base_env():
    env = {"PATH": os.defpath}
    if WINDOWS:
        env.update(
            {
                k: os.environ[k]
                for k in ("SystemRoot", "TEMP", "TMP", "WINDIR", "ComSpec")
                if k in os.environ
            }
        )
        env["PATH"] = str(Path(env["SystemRoot"]) / "System32")
    return env


@contextlib.contextmanager
def stack(port, *, download=False):
    backend_port = free_port()
    while backend_port == port:
        backend_port = free_port()
    home = RUNTIME / "ollama-home"
    home.mkdir(exist_ok=True, mode=0o700)
    env = dict(
        base_env(),
        HOME=str(home),
        USERPROFILE=str(home),
        LOCALAPPDATA=str(home),
        APPDATA=str(home),
        OLLAMA_HOST=f"127.0.0.1:{backend_port}",
        OLLAMA_MODELS=str(RUNTIME / "models"),
        OLLAMA_NO_CLOUD="1",
        OLLAMA_CONTEXT_LENGTH="4096",
        OLLAMA_MAX_LOADED_MODELS="1",
        NO_PROXY="localhost,127.0.0.1",
    )
    if download:
        for name in ("HTTPS_PROXY", "https_proxy", "SSL_CERT_FILE", "SSL_CERT_DIR"):
            if name in os.environ:
                env[name] = os.environ[name]
    with child([OLLAMA, "serve"], env, RUNTIME / "ollama.log") as engine:
        wait_ready(engine, backend_port, "/api/version")
        installed = {
            model["name"] for model in request(backend_port, "/api/tags")["models"]
        }
        for model in (CHAT_MODEL, EMBEDDING_MODEL):
            if model not in installed:
                if not download:
                    raise RuntimeError(
                        f"Local model {model} missing. Rerun the full installer."
                    )
                pull(backend_port, model)
        # -I deliberately excludes the script directory from sys.path.
        verifier = runpy.run_path(str(Path(__file__).with_name("model_pins.py")))
        verifier["verify_models"](RUNTIME / "models", (CHAT_MODEL, EMBEDDING_MODEL))
        eridu_env = dict(
            base_env(), ERIDU_HTTP_PORT=str(port), ERIDU_OLLAMA_PORT=str(backend_port)
        )
        with child([ERIDU], eridu_env, RUNTIME / "eridu.log") as adapter:
            wait_ready(adapter, port, "/lms-status")
            yield engine, adapter


def check_persistence_and_verifier() -> None:
    from babylon60.bft.cortex_persist_ledger import CortexEvent, CortexPersistLedger

    with tempfile.TemporaryDirectory(dir=RUNTIME) as temp:
        path = Path(temp) / "cortex.db"
        ledger = CortexPersistLedger(path)
        event = CortexEvent(
            "INSTALL_CHECK", {"component": "CORTEX"}, "local-installation-check"
        )
        saved = ledger.append_event(event)
        checkpoint = ledger.get_checkpoint()
        reopened = CortexPersistLedger(path)
        events = reopened.query_events(event_type="INSTALL_CHECK", limit=1)
        if not events or events[0]["entry_hash"] != saved["entry_hash"]:
            raise RuntimeError("CORTEX failed its durable write/read check")
        print("CORTEX: event persisted and read back from SQLite.", flush=True)
        if not reopened.verify_integrity(expected_checkpoint=checkpoint):
            raise RuntimeError("The ledger did not match its saved checkpoint")
        # Use the independent verifier's installed entry point for certificates and evidence packs.
        subprocess.run(
            [BIN / ("nemesis-verify" + EXE), "--help"],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        print(
            "NEMESIS: ledger checkpoint verified and evidence verification command available.",
            flush=True,
        )


def check_inference() -> None:
    port = free_port()
    with stack(port, download=True):
        models = request(port, "/v1/models")["data"]
        if not {CHAT_MODEL, EMBEDDING_MODEL} <= {model["id"] for model in models}:
            raise RuntimeError("ERIDU did not list both installed models")
        completion = request(
            port,
            "/v1/chat/completions",
            {
                "model": CHAT_MODEL,
                "messages": [{"role": "user", "content": "Write a short greeting."}],
                "max_tokens": 16,
                "temperature": 0,
            },
            timeout=180,
        )
        generated = completion["usage"]["completion_tokens"]
        output = completion["choices"][0]["message"]["content"]
        if not output.strip() or not 1 <= generated <= 16:
            raise RuntimeError("ERIDU did not produce a bounded local completion")
        embedding = request(
            port,
            "/v1/embeddings",
            {"model": EMBEDDING_MODEL, "input": "BABYLON-60 installation check"},
            timeout=180,
        )["data"][0]["embedding"]
        if not embedding or not all(math.isfinite(value) for value in embedding):
            raise RuntimeError("ERIDU did not generate a finite embedding")
    print(
        f"ERIDU: generated {generated} tokens and a {len(embedding)}-dimension embedding locally.",
        flush=True,
    )


AXIOM_SAMPLE = (
    "let id : fn :^1 (x: type 0) -> type 0 = fn :^1 x -> x;\nid UnitType\nquit\n"
)
ANVIL_SAMPLE = (
    "fn add(mut a: u64, b: u64) -> u64 where { a > 0, b > 0, a' == a + b } "
    "{ a += b; return a; }"
)


def install_and_check_tools():
    folder = ROOT / "distribution" / TARGET
    hashes = json.loads((folder / "SHA256SUMS.json").read_text(encoding="utf-8"))
    programs = {"anvil" + EXE, "micro-axiom-0" + EXE, ERIDU.name}
    if set(hashes) != programs:
        raise RuntimeError("The native tools manifest is incomplete")
    with tempfile.TemporaryDirectory(dir=RUNTIME) as temp:
        staging = Path(temp)
        for name in sorted(programs):
            staged = staging / name
            shutil.copyfile(folder / name, staged)
            if digest(staged) != hashes[name]:
                raise RuntimeError(f"Native executable SHA-256 mismatch: {name}")
            staged.chmod(0o700)
        for name in sorted(programs):
            (staging / name).replace(ERIDU if name == ERIDU.name else BIN / name)
        normalized = subprocess.check_output(
            [BIN / ("micro-axiom-0" + EXE)],
            input=AXIOM_SAMPLE,
            encoding="utf-8",
            timeout=30,
        )
        if "id defined." not in normalized or "==> Val: UnitType" not in normalized:
            raise RuntimeError(
                "AXIOM-0 did not normalize the typed identity application"
            )
        print("  [ok] AXIOM-0  /  Identidad tipada normalizada.", flush=True)
        sample = staging / "hello.anv"
        sample.write_text(ANVIL_SAMPLE, encoding="utf-8")
        anvil = BIN / ("anvil" + EXE)
        subprocess.run(
            [anvil, "check", sample], check=True, timeout=30, stdout=subprocess.DEVNULL
        )
        tree = json.loads(subprocess.check_output([anvil, "ast", sample], timeout=30))
        if not tree["items"]:
            raise RuntimeError("Anvil-Lang returned an empty AST")
        print("  [ok] Anvil-Lang MIT  /  Tipos y sintaxis verificados.", flush=True)

        wrapper = staging / ("sharur-inventory.cmd" if WINDOWS else "sharur-inventory")
        if WINDOWS:
            content = '@"%~dp0python.exe" -I -X utf8 "%~dp0..\\..\\scripts\\sharur_inventory.py" %*\n'
        else:
            content = '#!/bin/sh\nbin=$(dirname "$0")\nexec "$bin/python" -I -X utf8 "$bin/../../scripts/sharur_inventory.py" "$@"\n'
        wrapper.write_text(content, encoding="ascii")
        wrapper.chmod(0o700)
        wrapper.replace(BIN / wrapper.name)
        candidate = staging / "target"
        candidate.mkdir()
        (candidate / "demo").write_bytes(b"disposable")
        data = json.loads(
            subprocess.check_output([BIN / wrapper.name, staging], timeout=30)
        )
        if not any(
            row["path"] == "target" and row["apparent_bytes"] == 10
            for row in data["candidates"]
        ):
            raise RuntimeError("SHARUR did not report the test build output")
        if not (candidate / "demo").is_file():
            raise RuntimeError("SHARUR modified the test output")
        print("  [ok] SHARUR  /  Inventario de solo lectura.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["install", "serve"])
    parser.add_argument("--port", type=int, default=1234)
    args = parser.parse_args()
    if TARGET not in ARCHIVES:
        parser.error(f"Unsupported platform: {TARGET}")
    if not 1 <= args.port <= 65535:
        parser.error("Expected port 1..65535")
    try:
        with install_lock():
            if args.action == "install":
                print(f"\n  BABYLON-60  /  {TARGET}  ·  Edición completa\n", flush=True)
                install_and_check_tools()
                check_persistence_and_verifier()
                install_engine()
                check_inference()
                print("\n  [ok] BABYLON-60  /  Instalación completa.\n", flush=True)
            else:
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", args.port))
                with stack(args.port) as (engine, adapter):
                    print(f"  ERIDU  /  http://127.0.0.1:{args.port}/hud", flush=True)
                    print(
                        f"  API    /  http://127.0.0.1:{args.port}/v1   ·   Ctrl+C para cerrar",
                        flush=True,
                    )
                    while engine.poll() is None and adapter.poll() is None:
                        time.sleep(0.25)
                    raise RuntimeError("An inference process exited")
    except KeyboardInterrupt:
        return 130
    except (
        OSError,
        ValueError,
        RuntimeError,
        subprocess.SubprocessError,
        zipfile.BadZipFile,
    ) as error:
        parser.exit(1, f"Instalación detenida. {error}\nRegistros en {RUNTIME}\n")
    return 0


if __name__ == "__main__":

    def interrupted(*_args):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupted)
    if WINDOWS:
        signal.signal(signal.SIGBREAK, interrupted)
    raise SystemExit(main())
