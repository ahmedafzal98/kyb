"""The waitlist: people who want to hear about monitoring alerts, bulk checks or API access.

Stored in .data/waitlist.sqlite3 (ignored by git). Only the email address, the chosen
interest and the date (no time) are kept: never a company number, a name or an IP
address. Emails are never logged. `main.py waitlist delete EMAIL` removes one on request.
"""
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parent.parent / ".data"
FILE_NAME = "waitlist.sqlite3"
INTERESTS = ("monitoring", "bulk", "api")
MAX_EMAIL = 254
# A practical check, not the full RFC: one @, no spaces, a dot in the domain
EMAIL = re.compile(r"[^@\s]{1,64}@[^@\s.]+(\.[^@\s.]+)+")


def waitlist_path() -> Path:
    return Path(os.getenv("KYB_DATA_DIR") or DEFAULT_DIR) / FILE_NAME


def normalise_email(value) -> str:
    """The address in lower case without spaces around it. Raises ValueError if not valid."""
    email = str(value or "").strip().lower()
    if len(email) > MAX_EMAIL or not EMAIL.fullmatch(email):
        raise ValueError("email")
    return email


class WaitlistStore:
    def __init__(self, path: Path | None = None, today=None):
        self.path = Path(path or waitlist_path())
        self.today = today or (lambda: datetime.now(timezone.utc).date().isoformat())

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        os.chmod(self.path, 0o600)
        db.execute("CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, "
                   "interest TEXT NOT NULL, date TEXT NOT NULL)")
        return db

    def add(self, email: str, interest: str) -> None:
        """Add an address, or update its interest and date if it is already there."""
        email = normalise_email(email)
        if interest not in INTERESTS:
            raise ValueError("interest")
        with self._connect() as db:
            db.execute("INSERT INTO waitlist VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET "
                       "interest = excluded.interest, date = excluded.date",
                       (email, interest, self.today()))

    def delete_before(self, date: str) -> int:
        """Delete rows saved before this ISO date (YYYY-MM-DD). Returns how many were removed."""
        if not self.path.exists():
            return 0
        with self._connect() as db:
            return db.execute("DELETE FROM waitlist WHERE date < ?", (date,)).rowcount

    def list(self) -> list[dict]:
        with self._connect() as db:
            rows = db.execute("SELECT email, interest, date FROM waitlist ORDER BY date, email").fetchall()
        return [{"email": e, "interest": i, "date": d} for e, i, d in rows]

    def delete(self, email: str) -> bool:
        try:
            email = normalise_email(email)
        except ValueError:
            return False
        with self._connect() as db:
            return db.execute("DELETE FROM waitlist WHERE email = ?", (email,)).rowcount > 0

    def counts(self) -> dict[str, int]:
        """Number of addresses per interest, including zero counts."""
        with self._connect() as db:
            rows = dict(db.execute("SELECT interest, COUNT(*) FROM waitlist GROUP BY interest").fetchall())
        return {interest: rows.get(interest, 0) for interest in INTERESTS}
