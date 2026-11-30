"""SIC code descriptions and risk lists, from data/sic_risk.json (must be reviewed regularly)."""
import json
from functools import lru_cache
from pathlib import Path

CONFIG_FILE = Path(__file__).resolve().parent.parent / "data" / "sic_risk.json"
# Plain-English phrases for SIC 2007 codes (reviewed by hand: scripts/review_sic.py)
CODES_FILE = Path(__file__).resolve().parent.parent / "data" / "sic_codes.json"


@lru_cache(maxsize=1)
def _config() -> dict:
    return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))


def list_version() -> dict:
    return {key: _config()[key] for key in ("version", "last_reviewed")}


def describe(code: str) -> str:
    data = _config()
    return (data["descriptions"].get(code) or data["sic_2003_descriptions"].get(code)
            or "unknown code")


def is_regulated(code: str) -> bool:
    # Only five-digit codes: in SIC 2003, 6420 is telecommunications
    return (len(code) == 5 and code.startswith(tuple(_config()["regulated_prefixes"]))
            and code not in _config()["regulated_excluded"])


def is_high_risk(code: str) -> bool:
    return code in _config()["high_risk_activity"]


def is_cash_intensive(code: str) -> bool:
    return code in _config()["cash_intensive"]


def company_codes(company: dict) -> list[str]:
    """The company's SIC codes as text, without repeats."""
    return list(dict.fromkeys(str(code) for code in company.get("sic_codes") or []))


@lru_cache(maxsize=1)
def _codes() -> dict:
    return json.loads(CODES_FILE.read_text(encoding="utf-8"))["codes"]


def is_sic_2007(code: str) -> bool:
    return code in _config()["descriptions"]


def is_sic_2003(code: str) -> bool:
    """An older SIC 2003 code (four digits): it has an official description but no plain phrase."""
    return not is_sic_2007(code) and code in _config()["sic_2003_descriptions"]


def official(code: str) -> str | None:
    """The official Companies House description, or None for an unknown code."""
    data = _config()
    return data["descriptions"].get(code) or data["sic_2003_descriptions"].get(code)


def plain(code: str) -> str | None:
    """The plain-English phrase for a SIC 2007 code, or None."""
    entry = _codes().get(code)
    return entry["plain"] if entry else None


def is_vague(code: str) -> bool:
    """A catch-all code that says little about what a company really does."""
    entry = _codes().get(code)
    return bool(entry and entry["vague"])


def section_of(code: str) -> str | None:
    """The SIC 2007 section letter (A to U), or None for other codes."""
    entry = _codes().get(code)
    return entry["section"] if entry else None
