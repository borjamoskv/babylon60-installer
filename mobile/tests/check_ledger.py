"""Cross-check a mobile SQLite export with the installed BABYLON 60 engine."""

import json
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from uuid import UUID

from babylon60.bft.cortex_persist_ledger import CortexEvent, CortexPersistLedger
from babylon60.install_genesis import initialize


def check(source: Path, expected_head: str) -> None:
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / "mobile.sqlite"
        shutil.copyfile(source, path)
        with closing(sqlite3.connect(path)) as db:
            db.row_factory = sqlite3.Row
            rows = db.execute("SELECT * FROM cortex_ledger ORDER BY seq").fetchall()
            assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            assert rows[0]["event_type"] == "installation.genesis"
            assert rows[0]["agent_id"] == "babylon60-installer"
            assert rows[0]["domain"] == "babylon60.local"
            assert rows[0]["cortex_taint"] == "local:installation"
            assert UUID(json.loads(rows[0]["payload_json"])["installation_id"]).version == 4
            assert datetime.fromisoformat(rows[0]["timestamp"]).utcoffset() == timedelta(0)
            for sql in ("DELETE FROM cortex_ledger", "UPDATE cortex_ledger SET seq=seq"):
                try:
                    db.execute(sql)
                except sqlite3.IntegrityError as exc:
                    assert "C5 BFT" in str(exc)
                    db.rollback()
                else:
                    raise AssertionError("Missing SQLite immutability trigger")

        receipt = initialize(path)
        assert not receipt.created and receipt.has_genesis
        assert receipt.first_hash == rows[0]["entry_hash"]
        assert receipt.entries == len(rows)
        ledger = CortexPersistLedger(path)
        assert ledger.verify_integrity()
        assert ledger.get_checkpoint().head_hash == expected_head
        for row in rows:
            # Exercise desktop canonical JSON and UUIDv5, not just row digests.
            replay = ledger.append_event(CortexEvent(
                event_type=row["event_type"],
                agent_id=row["agent_id"],
                cortex_taint=row["cortex_taint"],
                domain=row["domain"],
                payload=json.loads(row["payload_json"]),
            ))
            assert replay["status"] == "DUPLICATE_IGNORED"
            assert replay["event_id"] == row["event_id"]
        ledger.append_event(CortexEvent("desktop.test", {"seen": len(rows)}, "local:test"))
        assert ledger.get_checkpoint().entries == len(rows) + 1
        print(f"Verified {len(rows)} mobile entries and desktop continuation")


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2])
