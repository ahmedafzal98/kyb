"""Tests for the golden runner. No API calls are made; the live run is `main.py golden`."""
import main
from kyb.client import CompaniesHouseError
from kyb.golden import load_golden, run_golden


def entry(number, expected):
    return {"company_number": number, "name": f"CO {number}", "group": "g",
            "expected_level": expected, "reason": "r"}


def fake_build(number):
    if number == "3":
        return None
    if number == "4":
        raise CompaniesHouseError("API error")
    return {"risk": {"level": "Low", "score": 5, "explanation": "Low risk."},
            "red_flags": [{"code": "A", "points": 5}], "api_calls": 6}


def test_run_golden_compares_and_survives_errors(capsys):
    rows = run_golden([entry("1", "Low"), entry("2", "High"), entry("3", "Low"), entry("4", "Low")],
                      fake_build)
    assert [r["match"] for r in rows] == [True, False, False, False]
    assert [r["error"] for r in rows] == [None, None, "not found", "API error"]
    main.print_golden(rows)
    assert capsys.readouterr().out.strip().endswith("1 of 4 match")


def test_golden_file():
    companies = load_golden()
    assert len(companies) == len({c["company_number"] for c in companies}) == 27  # 20 planned; two groups are short (see the file)
    for c in companies:
        assert c["expected_level"] in ("Low", "Medium", "High")
        assert c["name"] and c["group"] and c["reason"]
