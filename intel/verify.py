"""Install in an empty account directory on native Intel hardware, then restart."""

import hashlib
import json
import os
import platform
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
from contextlib import closing
from pathlib import Path


def entries(db):
    assert db.is_file()
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute("SELECT * FROM cortex_ledger ORDER BY seq").fetchall()


def check_server(root, env, log, *, first):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    command = ["install.sh", "--profile", "full", "--serve"] if first else ["eridu.sh"]
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    base = f"http://127.0.0.1:{port}"
    with log.open("ab") as output:
        run = subprocess.Popen(
            ["/bin/bash", *command, "--port", str(port)],
            cwd=root,
            env=env,
            stdout=output,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        ready = False
        try:
            deadline = time.monotonic() + (1800 if first else 120)
            while time.monotonic() < deadline:
                if run.poll() is not None:
                    raise RuntimeError(f"Launcher exited with code {run.returncode}")
                try:
                    with client.open(base + "/lms-status", timeout=2) as res:
                        assert json.load(res)["package"] == "eridu-infer"
                except OSError:
                    time.sleep(1)
                    continue
                ready = True
                break
            assert ready, "ERIDU did not start"
            with client.open(base + "/v1/models", timeout=10) as res:
                ids = {item["id"] for item in json.load(res)["data"]}
                assert {"qwen3-vl:4b-instruct", "qwen3-embedding:0.6b"} <= ids
            with client.open(base + "/hud", timeout=10) as res:
                assert b"ERIDU" in res.read().upper()
            print("ERIDU API, HUD and both local models are ready.", flush=True)
        finally:
            if run.poll() is None:
                if ready:
                    run.send_signal(signal.SIGTERM)
                else:
                    os.killpg(run.pid, signal.SIGTERM)
                try:
                    run.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    os.killpg(run.pid, signal.SIGKILL)
                    run.wait()
        assert run.returncode == 130
    with socket.socket() as sock:
        assert sock.connect_ex(("127.0.0.1", port)) != 0


def verify(package, directory):
    assert platform.system() == "Darwin" and platform.machine() == "x86_64"
    print(hashlib.sha256(package.read_bytes()).hexdigest(), package.name, flush=True)
    home = directory / "Intel User"
    home.mkdir()
    root = home / "BABYLON 60"
    ledger = home / ".babylon60" / "mcp_ledger.db"
    subprocess.run(["ditto", "-x", "-k", package.resolve(), root], check=True)
    # No Homebrew, Rust, preinstalled uv or custom BABYLON_HOME.
    env = {
        "HOME": str(home),
        "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
        "TMPDIR": str(directory),
        "LANG": "es_ES.UTF-8",
        "NO_COLOR": "1",
    }
    subprocess.run(
        ["/bin/bash", "install.sh", "--dry-run"], cwd=root, env=env, check=True
    )
    assert (
        not ledger.exists()
        and not (root / ".venv").exists()
        and not (root / ".babylon-runtime").exists()
    )
    log = directory / "install.log"
    try:
        check_server(root, env, log, first=True)
        receipt = log.read_text(errors="replace")
        assert receipt.index("Génesis registrado") < receipt.index(
            "Downloading pinned Ollama"
        )
        assert "ERIDU: generated" in receipt and "1024-dimension embedding" in receipt
        before = entries(ledger)
        assert len(before) == 1
        with closing(sqlite3.connect(ledger)) as conn:
            assert conn.execute(
                "SELECT seq,event_type FROM cortex_ledger"
            ).fetchall() == [(1, "installation.genesis")]
        subprocess.run(
            [
                ".venv/bin/python",
                "-I",
                "-c",
                "import cbor2, cryptography, platform; assert platform.machine() == 'x86_64'; print(cryptography.__version__)",
            ],
            cwd=root,
            env=env,
            check=True,
        )
        with log.open("ab") as output:
            subprocess.run(
                ["/bin/bash", "install.sh", "--profile", "full"],
                cwd=root,
                env=env,
                check=True,
                stdout=output,
                stderr=subprocess.STDOUT,
            )
        again = log.read_text(errors="replace")
        assert (
            "Génesis original" in again
            and again.count("Downloading pinned Ollama") == 1
        )
        assert again.count("ERIDU: generated") == 2
        assert entries(ledger) == before
        check_server(root, env, log, first=False)
        assert entries(ledger) == before
        print(
            "Verified Intel Genesis, native tools, inference, unchanged ledger and restart without pulling.",
            flush=True,
        )
    finally:
        if log.exists():
            lines = log.read_text(errors="replace").splitlines()
            for line in lines:
                if any(
                    marker in line
                    for marker in (
                        "Génesis",
                        "NEMESIS:",
                        "AXIOM-0:",
                        "SHARUR:",
                        "Anvil-Lang",
                        "ERIDU:",
                        "ERIDU ready",
                        "Downloading pinned",
                    )
                ):
                    print(line[:200])
            for line in lines[-22:]:
                if "https://" not in line:
                    print(line[:300])
        for path in (root / ".babylon-runtime").glob("*.log"):
            for line in path.read_text(errors="replace").splitlines()[-6:]:
                if "https://" not in line and "env=" not in line:
                    print(line[:200])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        verify(Path(sys.argv[1]), Path(temp))
