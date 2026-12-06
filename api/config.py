"""Settings from environment variables (.env is loaded by docker compose)."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    password: str
    secret_key: str
    cookie_secure: bool
    db_path: str
    backup_dir: str
    timezone: str
    static_dir: str
    start_scheduler: bool

    @classmethod
    def from_env(cls) -> "Settings":
        password = os.environ.get("PACE_PASSWORD", "")
        secret = os.environ.get("PACE_SECRET_KEY", "")
        if len(password) < 8:
            raise RuntimeError("PACE_PASSWORD must be set (8+ characters) in .env")
        if len(secret) < 16 or secret == "replace-with-random-string":
            raise RuntimeError("PACE_SECRET_KEY must be set to a long random string in .env")
        root = Path(__file__).resolve().parent.parent
        return cls(
            password=password,
            secret_key=secret,
            cookie_secure=os.environ.get("PACE_COOKIE_SECURE", "true").lower() != "false",
            db_path=os.environ.get("PACE_DB_PATH", str(root / "data" / "pace.db")),
            backup_dir=os.environ.get("PACE_BACKUP_DIR", str(root / "data" / "backups")),
            timezone=os.environ.get("PACE_TIMEZONE", "America/Chicago"),
            static_dir=os.environ.get("PACE_STATIC_DIR", str(root / "web" / "dist")),
            start_scheduler=os.environ.get("PACE_SCHEDULER", "true").lower() != "false",
        )
