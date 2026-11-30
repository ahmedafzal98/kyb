"""Answers from the report page: why the visitor is checking the company, and whether the
report was useful (with an optional comment).

Stored in .data/feedback.sqlite3 (ignored by git). Only these fields are kept: kind, answer,
comment, company type, risk level and the date (no time). Never an IP address, a company
number or a name.
"""
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_DIR = Path(__file__).resolve().parent.parent / ".data"
FILE_NAME = "feedback.sqlite3"
MAX_COMMENT = 300

# kind -> allowed answers. "useful_comment" is the optional comment sent after Yes or No,
# kept apart so the Yes/No counts are not doubled.
ANSWERS = {
    "purpose": ("new_client", "credit", "freelance", "investment", "other"),
    "useful": ("yes", "no"),
    "useful_comment": ("yes", "no"),
}
RISK_LEVELS = ("Low", "Medium", "High")
COMPANY_TYPE = re.compile(r"[a-z0-9-]{1,50}")


def feedback_path() -> Path:
    return Path(os.getenv("KYB_DATA_DIR") or DEFAULT_DIR) / FILE_NAME


def clean(kind: str, answer: str, comment: str | None = None, company_type: str | None = None,
          risk_level: str | None = None) -> dict:
    """Check one answer and return the row to save. Raises ValueError if it is not valid."""
    if kind not in ANSWERS:
        raise ValueError("kind")
    if answer not in ANSWERS[kind]:
        raise ValueError("answer")
    comment = (comment or "").strip() or None
    if kind == "useful_comment":
        if not comment:
            raise ValueError("comment")
    elif comment:
        raise ValueError("comment")
    if comment and len(comment) > MAX_COMMENT:
        raise ValueError("comment")
    if company_type is not None and not COMPANY_TYPE.fullmatch(company_type):
        raise ValueError("company_type")
    if risk_level is not None and risk_level not in RISK_LEVELS:
        raise ValueError("risk_level")
    return {"kind": kind, "answer": answer, "comment": comment, "company_type": company_type,
            "risk_level": risk_level}


class FeedbackStore:
    def __init__(self, path: Path | None = None, today=None):
        self.path = Path(path or feedback_path())
        self.today = today or (lambda: datetime.now(timezone.utc).date().isoformat())

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        os.chmod(self.path, 0o600)
        db.execute("CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, "
                   "answer TEXT NOT NULL, comment TEXT, company_type TEXT, risk_level TEXT, "
                   "date TEXT NOT NULL)")
        return db

    def add(self, **fields) -> None:
        row = clean(**fields)
        with self._connect() as db:
            db.execute("INSERT INTO feedback (kind, answer, comment, company_type, risk_level, date) "
                       "VALUES (?, ?, ?, ?, ?, ?)",
                       (row["kind"], row["answer"], row["comment"], row["company_type"],
                        row["risk_level"], self.today()))

    def delete_before(self, date: str) -> int:
        """Delete rows saved before this ISO date (YYYY-MM-DD). Returns how many were removed."""
        if not self.path.exists():
            return 0
        with self._connect() as db:
            return db.execute("DELETE FROM feedback WHERE date < ?", (date,)).rowcount

    def stats(self) -> list[dict]:
        """Counts per kind and answer, in the order of ANSWERS, including zero counts."""
        with self._connect() as db:
            rows = db.execute("SELECT kind, answer, COUNT(*) FROM feedback GROUP BY kind, answer").fetchall()
        counts = {(k, a): n for k, a, n in rows}
        return [{"kind": kind, "answer": answer, "count": counts.get((kind, answer), 0)}
                for kind, answers in ANSWERS.items() for answer in answers]
