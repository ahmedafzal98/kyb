"""SIC code descriptions and risk lists, from data/sic_risk.json (must be reviewed regularly)."""
import json
from functools import lru_cache
from pathlib import Path

CONFIG_FILE = Path(__file__).resolve().parent.parent / "data" / "sic_risk.json"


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
