"""API keys for customers of the web API.

Only a SHA-256 hash of each key is stored, in .data/api_keys.sqlite3 (ignored by git).
The key itself is shown once, when it is created. Keys are long random strings, so a
plain hash is enough: they cannot be guessed from it.
"""
import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parent.parent / ".data"
FILE_NAME = "api_keys.sqlite3"
PREFIX = "kyb_"


def key_hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def keys_path() -> Path:
    return Path(os.getenv("KYB_DATA_DIR") or DEFAULT_DIR) / FILE_NAME


class KeyStore:
    def __init__(self, path: Path | None = None):
        self.path = Path(path or keys_path())

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        os.chmod(self.path, 0o600)
        db.execute("CREATE TABLE IF NOT EXISTS api_keys (name TEXT PRIMARY KEY, "
                   "key_hash TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL)")
        return db

    def create(self, name: str) -> str:
        """Create a key and return it. It is not stored, so it cannot be shown again."""
        name = name.strip()
        if not name:
            raise ValueError("A key needs a name")
        key = PREFIX + secrets.token_urlsafe(32)
        created = datetime.now(timezone.utc).isoformat(timespec="seconds")
        try:
            with self._connect() as db:
                db.execute("INSERT INTO api_keys VALUES (?, ?, ?)", (name, key_hash(key), created))
        except sqlite3.IntegrityError as e:
            raise ValueError(f"A key named '{name}' already exists") from e
        return key

    def verify(self, key: str | None) -> str | None:
        """Return the key's name, or None if the key is unknown."""
        if not key or not key.startswith(PREFIX):
            return None
        with self._connect() as db:
            row = db.execute("SELECT name FROM api_keys WHERE key_hash = ?", (key_hash(key),)).fetchone()
        return row[0] if row else None

    def list(self) -> list[dict]:
        with self._connect() as db:
            rows = db.execute("SELECT name, created_at FROM api_keys ORDER BY created_at").fetchall()
        return [{"name": n, "created_at": c} for n, c in rows]

    def delete(self, name: str) -> bool:
        with self._connect() as db:
            return db.execute("DELETE FROM api_keys WHERE name = ?", (name,)).rowcount > 0
