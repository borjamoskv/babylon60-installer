"""Install from an actual ZIP with disposable state, then inspect the committed SQLite rows."""

import argparse
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import uuid
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile


def verify(archive, root, *, clean_profile=False):
    windows = os.name == "nt"
    install = root / "BABYLON 60"
    home = root / "local state"
    env = dict(os.environ, BABYLON_HOME=str(home), CI="1", LC_ALL="C", NO_COLOR="1")
    if clean_profile:
        profile = root / "new user"
        profile.mkdir()
        home = profile / ".babylon60"
        env.pop("BABYLON_HOME")
        env["USERPROFILE" if windows else "HOME"] = str(profile)
        if windows:
            system = Path(env["SYSTEMROOT"]) / "System32"
            env["PATH"] = os.pathsep.join(
                [str(system), str(system / "WindowsPowerShell" / "v1.0")]
            )
        else:
            env["PATH"] = "/usr/bin:/bin"
        assert not shutil.which("uv", path=env["PATH"])
        print("Testing the default ledger path with no uv on PATH.", flush=True)
    ledger = home / "mcp_ledger.db"
    with ZipFile(archive) as bundle:
        bundle.extractall(install)
    venv = install / ".venv"
    if windows:
        preview = [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            "install.ps1",
            "-DryRun",
        ]
        command = ["cmd.exe", "/d", "/c", "Instalar-Windows.cmd"]
        python = venv / "Scripts" / "python.exe"
    else:
        command = ["bash", "install.sh"]
        preview = command + ["--dry-run"]
        python = venv / "bin" / "python"

    def run(args):
        result = subprocess.run(
            args, check=False, cwd=install, env=env, stdout=subprocess.PIPE, timeout=360
        )
        print(result.stdout.decode("utf-8", errors="replace"), flush=True)
        result.check_returncode()
        return result.stdout

    run(preview)
    assert not home.exists() and not venv.exists()
    first = run(command)
    assert ledger.is_file() and b"#000001" in first
    assert not list(install.glob(".uv-stage*"))
    with closing(sqlite3.connect(ledger)) as db:
        (row,) = db.execute(
            "SELECT seq, event_type, payload_json, timestamp, entry_hash FROM cortex_ledger"
        ).fetchall()
        before = db.execute("SELECT * FROM cortex_ledger").fetchall()
    assert row[:2] == (1, "installation.genesis")
    payload = json.loads(row[2])
    assert (
        payload["version"] == "5.1.0"
        and uuid.UUID(payload["installation_id"]).version == 4
    )
    assert datetime.fromisoformat(row[3]).utcoffset().total_seconds() == 0
    repeat = run(command)
    fingerprint = row[4][:16].upper().encode()
    for output in (first, repeat):
        assert fingerprint in output.replace(b" ", b"")
    with closing(sqlite3.connect(ledger)) as db:
        assert db.execute("SELECT * FROM cortex_ledger").fetchall() == before
    run(
        [
            str(python),
            "-I",
            "-c",
            (
                "import sys; from babylon60.bft.cortex_persist_ledger import CortexPersistLedger; "
                "assert CortexPersistLedger(sys.argv[1]).verify_integrity()"
            ),
            str(ledger),
        ]
    )
    print("Verified dry run, Genesis #000001, unchanged reinstall and chain integrity.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clean-profile", action="store_true")
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        verify(args.archive, Path(temp), clean_profile=args.clean_profile)
