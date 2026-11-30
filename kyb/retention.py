"""How long data is kept, and the daily job that deletes what is older.

The limits live in data/retention.json. The website's privacy policy reads the same file
(web/src/lib/site.ts), so the policy and `main.py cleanup` always agree.
"""
import json
from datetime import date, datetime, timezone
from functools import lru_cache
from pathlib import Path

from kyb.cache import ResponseCache
from kyb.feedback import FeedbackStore
from kyb.waitlist import WaitlistStore

RETENTION_FILE = Path(__file__).resolve().parent.parent / "data" / "retention.json"


@lru_cache(maxsize=1)
def load_retention() -> dict:
    return json.loads(RETENTION_FILE.read_text(encoding="utf-8"))


def months_before(day: date, months: int) -> date:
    """The same day of the month, `months` earlier (the last day if that month is shorter)."""
    index = day.year * 12 + day.month - 1 - months
    year, month = divmod(index, 12)
    month += 1
    for d in (day.day, 30, 29, 28):
        try:
            return date(year, month, d)
        except ValueError:
            continue
    raise AssertionError("unreachable")


def cleanup(today: date | None = None, feedback: FeedbackStore | None = None,
            waitlist: WaitlistStore | None = None, cache: ResponseCache | None = None,
            limits: dict | None = None) -> dict[str, int]:
    """Delete feedback and waitlist rows older than their limit, and expired cache entries.
    Returns how many of each were removed."""
    limits = limits or load_retention()
    today = today or datetime.now(timezone.utc).date()
    feedback_cutoff = months_before(today, limits["feedback_months"]).isoformat()
    waitlist_cutoff = months_before(today, limits["waitlist_months"]).isoformat()
    return {
        "feedback": (feedback or FeedbackStore()).delete_before(feedback_cutoff),
        "waitlist": (waitlist or WaitlistStore()).delete_before(waitlist_cutoff),
        "cache": (cache or ResponseCache()).delete_expired(),
    }
