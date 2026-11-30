"""A small file cache (SQLite) for Companies House responses.

It holds personal data (names of directors and owners), so entries expire (24 hours for
data, 1 hour for "not found") and `python3 main.py cache clear` deletes the whole file.
Keys hold the request path and parameters only, never the API key.
"""
import json
import os
import sqlite3
import time
from dataclasses import dataclass
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parent.parent / ".cache"
FILE_NAME = "responses.sqlite3"


@dataclass(frozen=True)
class CacheHit:
    body: dict | None  # None means "not found" (404)
    fetched_at: float  # Unix time when Companies House returned it


def cache_dir() -> Path:
    return Path(os.getenv("KYB_CACHE_DIR") or DEFAULT_DIR)


class ResponseCache:
    def __init__(self, path: Path | None = None, ttl_seconds: float = 86400,
                 not_found_ttl_seconds: float = 3600, clock=time.time):
        self.path = Path(path or cache_dir() / FILE_NAME)
        self.ttl, self.not_found_ttl, self.clock = ttl_seconds, not_found_ttl_seconds, clock

    def _connect(self) -> sqlite3.Connection:
        # Only the owner of the folder can read it
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        os.chmod(self.path, 0o600)
        db.execute("CREATE TABLE IF NOT EXISTS responses ("
                   "key TEXT PRIMARY KEY, body TEXT, fetched_at REAL NOT NULL, "
                   "expires_at REAL NOT NULL)")
        return db

    def get(self, key: str) -> CacheHit | None:
        with self._connect() as db:
            row = db.execute("SELECT body, fetched_at, expires_at FROM responses WHERE key = ?",
                             (key,)).fetchone()
        if not row or row[2] <= self.clock():
            return None
        return CacheHit(json.loads(row[0]) if row[0] is not None else None, row[1])

    def put(self, key: str, body: dict | None, fetched_at: float) -> None:
        ttl = self.ttl if body is not None else self.not_found_ttl
        with self._connect() as db:
            # Expired entries are removed whenever something is written
            db.execute("DELETE FROM responses WHERE expires_at <= ?", (self.clock(),))
            db.execute("INSERT OR REPLACE INTO responses VALUES (?, ?, ?, ?)",
                       (key, json.dumps(body) if body is not None else None, fetched_at,
                        fetched_at + ttl))

    def delete_expired(self) -> int:
        """Delete entries that are past their expiry. Returns how many were removed."""
        if not self.path.exists():
            return 0
        with self._connect() as db:
            return db.execute("DELETE FROM responses WHERE expires_at <= ?", (self.clock(),)).rowcount

    def clear(self) -> int:
        """Delete the cache file. Returns how many entries it held."""
        if not self.path.exists():
            return 0
        with self._connect() as db:
            count = db.execute("SELECT COUNT(*) FROM responses").fetchone()[0]
        self.path.unlink()
        return count
