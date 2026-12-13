"""Install from an unpacked ZIP on a fresh runner and exercise its private stack."""

import hashlib
import os
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from pathlib import Path
from zipfile import ZipFile


def verify(package, directory):
    print(hashlib.sha256(package.read_bytes()).hexdigest(), package.name, flush=True)
    windows = os.name == "nt"
    root = directory / "BABYLON 60"
    home = directory / "user state"
    state = home / "mcp_ledger.db"
    runtime = root / ".babylon-runtime"
    with ZipFile(package) as archive:
        archive.extractall(root)
    env = dict(os.environ, BABYLON_HOME=str(home), LC_ALL="C", NO_COLOR="1")
    if windows:
        cmd = [
            "powershell.exe",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            "install.ps1",
            "-Profile",
            "full",
        ]
        dry = ["-DryRun"]
        python = root / ".venv/Scripts/python.exe"
    else:
        cmd = ["bash", "install.sh", "--profile", "full"]
        dry = ["--dry-run"]
        python = root / ".venv/bin/python"
    subprocess.run(cmd + dry, cwd=root, env=env, check=True)
    assert not home.exists() and not runtime.exists() and not python.exists()
    try:
        subprocess.run(cmd, cwd=root, env=env, check=True)
        assert state.is_file()
        with closing(sqlite3.connect(state)) as db:
            assert db.execute(
                "SELECT seq,event_type FROM cortex_ledger"
            ).fetchall() == [(1, "installation.genesis")]
        # No model pull permitted on subsequent starts.
        smoke = """
import runpy
module = runpy.run_path('scripts/install_full.py')
port = module['free_port']()
with module['stack'](port):
    assert module['request'](port, '/lms-status')['package'] == 'eridu-infer'
    models = module['request'](port, '/v1/models')['data']
    assert {'qwen3-vl:4b-instruct', 'qwen3-embedding:0.6b'} <= {entry['id'] for entry in models}
    with module['LOOPBACK'].open(f'http://127.0.0.1:{port}/hud', timeout=10) as r:
        assert r.status == 200 and b'ERIDU' in r.read().upper()
print('Verified Genesis, two local models, ERIDU API, HUD and restart without pulling.')
"""
        subprocess.run(
            [python, "-I", "-X", "utf8", "-c", smoke], cwd=root, env=env, check=True
        )
    except Exception:
        for path in runtime.glob("*.log"):
            print(path.name)
            for line in path.read_text(errors="replace").splitlines()[-9:]:
                if "https://" not in line and "env=" not in line:
                    print(line[:280])
        raise


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        verify(Path(sys.argv[1]), Path(temp))
