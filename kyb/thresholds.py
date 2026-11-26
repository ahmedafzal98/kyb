"""Loads the tunable thresholds from data/thresholds.json."""
import json
from functools import lru_cache
from pathlib import Path

CONFIG_FILE = Path(__file__).resolve().parent.parent / "data" / "thresholds.json"


@lru_cache(maxsize=1)
def load_thresholds() -> dict:
    return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
