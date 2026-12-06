"""Nightly SQLite backup using the online backup API (safe while the app is running)."""
from __future__ import annotations

import sqlite3
from datetime import datetime
from pathlib import Path

KEEP = 14


def backup_sqlite(db_path: str, backup_dir: str, keep: int = KEEP, now: datetime | None = None) -> Path:
    out_dir = Path(backup_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = (now or datetime.now()).strftime("%Y%m%d-%H%M%S")
    target = out_dir / f"pace-{stamp}.db"
    src = sqlite3.connect(db_path)
    dst = sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    backups = sorted(out_dir.glob("pace-*.db"))
    for old in backups[:-keep]:
        old.unlink()
    return target
