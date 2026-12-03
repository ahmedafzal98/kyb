"""Runs the golden set (data/golden_companies.json) and compares expected and actual levels.

It calls the live API, so it is not part of the normal tests. Expected levels are a human
reviewer's view, and real companies change over time: a mismatch is a prompt to look, not
always a bug. Output holds company names and numbers only, never names of people.
"""
import json
from pathlib import Path

from kyb.client import CompaniesHouseError
from kyb.service import build_report

CONFIG_FILE = Path(__file__).resolve().parent.parent / "data" / "golden_companies.json"


def load_golden() -> list[dict]:
    return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))["companies"]


def run_golden(companies: list[dict], build=build_report) -> list[dict]:
    """Check each company. One failure does not stop the others."""
    rows = []
    for entry in companies:
        row = {**entry, "actual": None, "score": None, "flags": [], "explanation": None,
               "api_calls": None, "error": None}
        try:
            report = build(entry["company_number"])
            if report:
                row.update(
                    actual=report["risk"]["level"], score=report["risk"]["score"],
                    flags=[[f["code"], f["points"]] for f in report["red_flags"]],
                    explanation=report["risk"]["explanation"], api_calls=report["api_calls"],
                )
            else:
                row["error"] = "not found"
        except CompaniesHouseError as e:
            row["error"] = str(e)
        # Optional: flag codes the report must raise, as well as the level
        codes = {code for code, _ in row["flags"]}
        row["missing_flags"] = [c for c in entry.get("expected_flags", []) if c not in codes]
        row["match"] = row["actual"] == entry["expected_level"] and not row["missing_flags"]
        rows.append(row)
    return rows
