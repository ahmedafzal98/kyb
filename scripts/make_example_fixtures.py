"""Writes web/tests/fixtures/examples/<number>.json: today's report for each example company
on the home page, without dates of birth or officer ids. The website test
(web/tests/design1.test.tsx) checks that the home page's "Show what we found" lines match
these reports, so after refreshing, fix web/src/components/examples.ts if that test fails.

Uses the 24-hour response cache; companies not in the cache are fetched from Companies House.
    .venv/bin/python scripts/make_example_fixtures.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from kyb.service import build_report, create_client  # noqa: E402

NUMBERS = ["00445790", "SL027245", "16630719"]   # the same as web/src/components/examples.ts
OUT = ROOT / "web" / "tests" / "fixtures" / "examples"
DROP = {"date_of_birth", "officer_id"}


def strip(value):
    if isinstance(value, dict):
        return {k: strip(v) for k, v in value.items() if k not in DROP}
    if isinstance(value, list):
        return [strip(v) for v in value]
    return value


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    client = create_client(use_cache=True)
    for number in NUMBERS:
        report = build_report(number, client=client)
        if report is None:
            sys.exit(f"Company {number} not found")
        path = OUT / f"{number}.json"
        path.write_text(json.dumps(strip(report), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)} ({report['risk']['level']})")


if __name__ == "__main__":
    main()
