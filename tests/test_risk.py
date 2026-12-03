"""Tests for the risk score, the explanation and the SIC rules. No API calls are made."""
import json
import re
from datetime import date

import pytest

import main
from kyb import risk, rules, sic
from kyb.service import build_report
from kyb.thresholds import load_thresholds

TODAY = date(2026, 11, 26)
LIMITS = load_thresholds()["risk"]
PERSON = {"children": [], "end": "person"}
LISTED = {"children": [], "end": "exemption"}
UNKNOWN = {"children": [], "end": "unexplained"}


def flag(points, code=None, severity="medium", reason="Something is noted"):
    return rules.make_flag(code or f"CODE_{points}", severity, points, reason, [("f", "v")])


def company(age=947, overdue=False, due="2027-01-01"):
    return {"age_months": age, "accounts": {"overdue": overdue, "next_due": due},
            "confirmation_statement": {"overdue": False, "next_due": due}}


def assess(flags, ownership=LISTED, officers=(), **kwargs):
    return risk.assess(flags, company(**kwargs), ownership, list(officers))


# ---------- Score and level ----------

@pytest.mark.parametrize("points, level", [
    ([], "Low"), ([24], "Low"), ([25], "Medium"), ([49], "Medium"), ([50], "High"),
    ([10, 14], "Low"), ([10, 15], "Medium"), ([25, 24], "Medium"), ([25, 15, 10], "High"),
])
def test_level_boundaries(points, level):
    result = assess([flag(p, code=f"C{i}") for i, p in enumerate(points)])
    assert (result["score"], result["level"]) == (sum(points), level)


def test_hard_stop_is_high_whatever_the_score():
    result = assess([flag(0, "NOT_ACTIVE", "hard_stop")])
    assert (result["score"], result["level"]) == (0, "High")


def test_info_flags_never_change_the_level():
    info = [flag(0, f"I{i}", "info") for i in range(10)]
    assert (assess(info)["score"], assess(info)["level"], assess(info)["top_factors"]) == (0, "Low", [])
    assert assess([flag(24)] + info)["level"] == "Low"
    assert "Something" not in assess(info)["explanation"]


def test_score_is_capped_at_100():
    assert assess([flag(30, f"C{i}") for i in range(5)])["score"] == 100
    assert assess([flag(50, "A"), flag(50, "B")])["score"] == 100


def test_each_code_counts_once():
    assert assess([flag(15, "A"), flag(15, "A"), flag(8, "A")])["score"] == 15


# ---------- Explanation ----------

def test_no_flags_uses_positive_facts():
    result = assess([])
    assert result["explanation"] == (
        "Low risk: the company is 78 years old, its filings are up to date, "
        "and its ownership ends at a listed company.")
    assert len(result["positive_factors"]) == 3


def test_no_flags_and_no_positive_facts():
    result = assess([], ownership=UNKNOWN, age=None, due=None)
    assert result["explanation"] == "Low risk: no points of concern were found."


@pytest.mark.parametrize("kwargs, missing", [
    ({"age": 35}, "years old"), ({"due": None}, "up to date"), ({"overdue": True}, "up to date"),
    ({"ownership": UNKNOWN}, "ownership"),
])
def test_positive_facts_need_supporting_data(kwargs, missing):
    assert not any(missing in fact for fact in assess([], **kwargs)["positive_factors"])


@pytest.mark.parametrize("statuses, stated", [
    (["complete", "not_provided"], True), (["complete", "overdue"], False),
    (["complete", "not_yet_due"], False), (["not_provided"], False), ([], False),
])
def test_identity_verification_as_positive_fact(statuses, stated):
    officers = [{"identity_verification": s} for s in statuses]
    facts = assess([], officers=officers)["positive_factors"]
    assert any("identity verification" in fact for fact in facts) is stated


def test_one_flag_low():
    young = rules.young_company({"date_of_creation": "2026-08-27"}, TODAY)
    assert assess([young], ownership=PERSON)["explanation"] == (
        "Low risk: the only point to note is that the company is 2 months old.")


def test_one_flag_medium():
    assert assess([flag(25)])["explanation"] == "Medium risk: something is noted."


def test_two_flags():
    result = assess([flag(8, "A", reason="First thing"), flag(10, "B", reason="Second thing")])
    assert result["explanation"] == "Low risk: points to note are that second thing and first thing."


def test_three_flags_like_the_specification():
    belize = rules.high_risk_jurisdiction_psc(
        {"company_number": "1", "company_name": "S", "depth": 0}, {"company_name": "X"}, {}, "Belize")
    young = rules.young_company({"date_of_creation": "2026-08-27"}, TODAY)
    counts = {"total": 52, "dissolved": 45, "short_appointments": 32, "current": 0}
    director = rules.nominee_director_pattern(
        {"name": "D", "officer_role": "director"}, {"outside_group": counts, "capped": False},
        load_thresholds()["nominee_pattern"])
    assert assess([young, belize, director])["explanation"] == (
        "High risk: an owner is registered in Belize, a director has 52 other appointments, "
        "45 dissolved, and the company is 2 months old.")


def test_more_than_three_flags_uses_the_highest_points():
    flags = [flag(p, f"C{p}", reason=f"Reason {p}") for p in (5, 30, 10, 25, 15)]
    result = assess(flags)
    assert result["explanation"] == (
        "High risk: reason 30, reason 25, and reason 15. 2 other flags also apply.")
    assert [f["points"] for f in result["top_factors"]] == [30, 25, 15]


def test_hard_stop_comes_first():
    stop = rules.not_active({"company_status": "dissolved"}, TODAY)
    result = assess([flag(25, reason="Other"), stop])
    assert result["explanation"] == "High risk: its status is 'dissolved' and other."
    assert result["top_factors"][0]["code"] == "NOT_ACTIVE"


def test_every_counted_flag_code_has_wording():
    source = open(rules.__file__, encoding="utf-8").read()
    # These are info flags
    found = set(re.findall(r'"([A-Z]+(?:_[A-Z]+)+)"', source)) - {
        "STATUS_UNKNOWN", "PSC_NAME_NEAR_MATCH", "OWNERSHIP_DEPTH_LIMIT", "MANY_SIC_CODES", "STATE_OWNER"}
    assert found == set(risk.CLAUSES)


@pytest.mark.parametrize("place, text", [
    ("United States", "in the United States"), ("Cayman Islands", "in the Cayman Islands"),
    ("Bahamas", "in the Bahamas"), ("Belize", "in Belize"),
])
def test_country_names_read_naturally(place, text):
    found = rules.non_uk_psc({"company_number": "1", "company_name": "S", "depth": 0},
                             {"company_name": "X", "detail": place}, {}, place)
    assert risk.clause(found).endswith(text)


def test_clause_with_a_comma_gets_a_comma_before_and():
    assert risk.join(["a, b", "c"]) == "a, b, and c"
    assert risk.join(["a", "b"]) == "a and b"


def test_merged_flags_are_worded_in_the_plural():
    co = {"company_number": "1", "company_name": "S", "depth": 0}
    flags = []
    for name, place in (("A", "Belize"), ("B", "Panama")):
        rules.add_flag(flags, rules.high_risk_jurisdiction_psc(co, {"company_name": name}, {}, place))
    assert risk.clause(flags[0]) == "2 owners are registered in Belize and Panama"


# ---------- SIC rules ----------

def sic_flags(*codes):
    return {f["code"]: f for f in rules.find_red_flags(
        {"company_status": "active", "sic_codes": list(codes)}, TODAY)}


def test_many_sic_codes_is_a_note_that_does_not_change_the_level():
    found = sic_flags("01110", "01120", "01130", "01140")
    result = assess([found["MANY_SIC_CODES"]])
    assert (result["score"], result["level"], result["top_factors"]) == (0, "Low", [])


def test_many_sic_codes():
    assert sic_flags("01110", "01120") == {}
    found = sic_flags("01110", "01120", "01130")["MANY_SIC_CODES"]
    assert (found["severity"], found["points"], len(found["evidence"])) == ("info", 0, 3)
    assert "MANY_SIC_CODES" not in sic_flags("01110", "01110", "01110")  # repeats count once


@pytest.mark.parametrize("code, regulated", [
    ("64209", False), ("64201", False), ("64205", False), ("64110", True), ("64301", True),
    ("64999", False), ("66190", False),   # counted as high-risk instead
    ("65110", True), ("66300", True), ("62012", False), ("67000", False),
    ("6420", False),   # SIC 2003: telecommunications
    ("6512", False),
])
def test_regulated_sic(code, regulated):
    found = sic_flags(code)
    assert ("REGULATED_SIC" in found) is regulated
    if regulated:
        assert (found["REGULATED_SIC"]["severity"], found["REGULATED_SIC"]["points"]) == ("medium", 10)


@pytest.mark.parametrize("code, high", [
    ("92000", True), ("45112", True), ("47770", True), ("46770", True), ("47781", True),
    ("64999", True), ("66190", True), ("47260", True), ("46342", True), ("25400", True),
    ("56103", False), ("62012", False),
])
def test_high_risk_activity(code, high):
    found = sic_flags(code)
    assert ("HIGH_RISK_ACTIVITY" in found) is high
    if high:
        flagged = found["HIGH_RISK_ACTIVITY"]
        assert (flagged["severity"], flagged["points"]) == ("medium", 15)
        assert flagged["evidence"][0]["value"]["code"] == code


@pytest.mark.parametrize("code", ["56103", "96020", "45200", "47799"])
def test_cash_intensive(code):
    found = sic_flags(code)
    assert set(found) == {"CASH_INTENSIVE_ACTIVITY"}
    assert (found["CASH_INTENSIVE_ACTIVITY"]["severity"],
            found["CASH_INTENSIVE_ACTIVITY"]["points"]) == ("low", 5)


def test_regulated_and_high_risk_code_counts_once_but_other_codes_still_count():
    assert set(sic_flags("64999")) == {"HIGH_RISK_ACTIVITY"}
    assert set(sic_flags("64999", "65110")) == {"HIGH_RISK_ACTIVITY", "REGULATED_SIC"}


def test_several_high_risk_codes_give_one_flag():
    assert len(sic_flags("92000", "45112")["HIGH_RISK_ACTIVITY"]["evidence"]) == 2


@pytest.mark.parametrize("codes", [None, []])
def test_missing_sic_codes(codes):
    assert rules.find_red_flags({"company_status": "active", "sic_codes": codes}, TODAY) == []


def test_sic_file():
    data = json.loads(sic.CONFIG_FILE.read_text(encoding="utf-8"))
    assert data["version"] == "v2" and data["last_reviewed"] and data["source"]
    assert len(data["descriptions"]) == 731
    assert all(data["descriptions"].values())
    assert set(data["high_risk_activity"]) <= set(data["descriptions"])
    assert not set(data["high_risk_activity"]) & set(data["cash_intensive"])
    assert all(data["high_risk_activity"].values()) and all(data["cash_intensive"].values())
    assert sic.describe("47110").startswith("Retail sale in non-specialised stores")
    assert sic.describe("6420") == "Telecommunications"
    assert sic.describe("00000") == "unknown code"


# ---------- Report and CLI ----------

class FakeClient:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def get_filing_history_page(self, number, categories, start, per_page=100):
        return None

    def get_company(self, number):
        return {"company_number": "1", "company_name": "TEST LTD", "company_status": "active",
                "date_of_creation": "2026-08-27", "sic_codes": ["92000"]}

    def get_officers(self, number):
        return [{"name": "D", "officer_role": "director", "identity_verification_details": {
            "appointment_verification_statement_due_on": "2027-01-15"}}]

    def get_pscs(self, number):
        return [{"kind": "individual-person-with-significant-control", "name": "P"}]

    def get_psc_statements(self, number): return []
    def get_exemptions(self, number): return None


def test_cli_starts_with_risk_and_ends_with_limitations_and_timestamp(capsys):
    report = build_report("1", client=FakeClient(), today=TODAY)
    json.dumps(report)
    main.print_report(report)
    lines = capsys.readouterr().out.strip().splitlines()
    assert lines[0] == "RISK: MEDIUM | score 30 of 100"
    assert lines[1].startswith("Medium risk: the company is 2 months old and it lists a higher-risk")
    assert lines[-1].startswith("Report generated at: ")
    text = "\n".join(lines)
    assert "SIC codes: 92000 Gambling and betting activities" in text
    assert "identity verification due by 2027-01-15 (0 points)" in text
    for expected in ("does not verify", "several officer records", "same-group check is approximate",
                     "Jurisdiction list v1"):
        assert any(expected in item for item in report["limitations"])
        assert expected in text
