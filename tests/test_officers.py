"""Tests for the officer checks. Uses a fake client; no real API calls are made."""
import copy
import json
from datetime import date

import pytest

import main
from kyb import rules
from kyb.client import CompaniesHouseClient
from kyb.officers import OfficerChecks, first_word, load_thresholds

TODAY = date(2026, 11, 26)
OLD = "2015-01-01"
NEW = "2026-06-01"
SHORT = "2015-03-01"  # resigned 2 months after OLD
SUBJECT = {"company_number": "00000001", "company_name": "TESCO STORES LIMITED",
           "registered_office_address": {"postal_code": "AL7 1GA"}}


def appointment(n, status="active", start=OLD, end=None, name="OTHER LTD"):
    return {"appointed_on": start, "resigned_on": end, "appointed_to": {
        "company_number": str(n).zfill(8), "company_name": name, "company_status": status}}


def many(count, start_at=100, **kwargs):
    return [appointment(start_at + i, **kwargs) for i in range(count)]


def officer(oid="a", role="director", residence="England", idv=True, **extra):
    details = {"appointment_verification_start_on": "2026-07-01",
               "appointment_verification_end_on": "9999-12-31"} if idv is True else idv
    return {"name": f"OFFICER {oid}", "officer_role": role, "country_of_residence": residence,
            "identity_verification_details": details,
            "links": {"officer": {"appointments": f"/officers/{oid}/appointments"}}, **extra}


class FakeClient:
    def __init__(self, appointments, postcodes=None):
        self.appointments, self.postcodes, self.lookups = appointments, postcodes or {}, []

    def get_appointments(self, link, limit):
        items = self.appointments.get(link.split("/")[2])
        return None if items is None else {"items": items[:limit], "total_results": len(items)}

    def get_company(self, number):
        self.lookups.append(number)
        return {"registered_office_address": {"postal_code": self.postcodes.get(number)}}


def check(items=(), officers=None, group=(), postcodes=None, thresholds=None):
    client = FakeClient({"a": list(items), "b": list(items)}, postcodes)
    result = OfficerChecks(client, SUBJECT, officers or [officer()], set(group), TODAY, thresholds)
    result.client = client
    return result


def codes(result):
    return [f["code"] for f in result.flags]


def test_ordinary_director():
    result = check([
        appointment(1),                                    # the company being checked
        appointment(2), appointment(3, "dissolved"), appointment(4, "liquidation"),
        appointment(5, start=NEW), appointment(6, end="2015-05-01"),
    ])
    summary = result.summaries[0]
    assert {k: summary[k] for k in ("total", "active", "dissolved", "other", "same_group")} == {
        "total": 5, "active": 3, "dissolved": 1, "other": 1, "same_group": 0}
    assert (summary["new_last_12_months"], summary["short_appointments"], summary["resigned"]) == (1, 1, 1)
    assert (result.flags, result.notes) == ([], [])


def test_director_with_no_other_companies():
    assert check([appointment(1)]).summaries[0]["total"] == 0


def test_two_roles_at_one_company_count_once_and_a_role_change_is_not_new():
    summary = check([appointment(2), appointment(2, start=NEW)]).summaries[0]
    assert (summary["total"], summary["new_last_12_months"], summary["appointments_found"]) == (1, 0, 2)


@pytest.mark.parametrize("start, end, short", [
    ("2020-01-01", "2020-07-01", 1),   # exactly 6 months
    ("2020-01-01", "2020-07-02", 0),
    ("2020-01-01", "2019-12-01", 0),   # ends before it starts: bad data
    ("2020-01-01", None, 0), (None, "2020-01-01", 0),
])
def test_short_appointments(start, end, short):
    assert check([appointment(2, start=start, end=end)]).summaries[0]["short_appointments"] == short


# ---------- Same group ----------

def test_many_same_group_companies_do_not_raise_the_pattern():
    by_tree = many(15, start_at=100)
    by_office = many(15, start_at=200, start=NEW, name="Tesco Something Ltd")
    postcodes = {a["appointed_to"]["company_number"]: "al71ga" for a in by_office}
    group = {a["appointed_to"]["company_number"] for a in by_tree}
    result = check(by_tree + by_office + [appointment(900)], group=group, postcodes=postcodes)
    summary = result.summaries[0]
    assert (summary["total"], summary["same_group"], summary["outside_group"]["total"]) == (31, 30, 1)
    assert result.flags == []


def test_same_group_needs_both_first_word_and_postcode():
    items = [appointment(2, name="TESCO A LTD"), appointment(3, name="TESCO B LTD"),
             appointment(4, name="OTHER LTD")]
    result = check(items, postcodes={"00000002": "AL7 1GA", "00000003": "SW1A 1AA", "00000004": "AL7 1GA"})
    assert result.summaries[0]["same_group"] == 1
    assert "00000004" not in result.client.lookups  # different name: no API call needed


def test_missing_postcodes_are_not_a_match():
    assert check([appointment(2, name="TESCO A LTD")]).summaries[0]["same_group"] == 0


def test_first_word_ignores_the():
    assert first_word("The Tesco Co") == first_word("TESCO PLC") == "tesco"
    assert first_word(None) == first_word("The") == ""


# ---------- NOMINEE_DIRECTOR_PATTERN ----------

@pytest.mark.parametrize("items, expected", [
    (many(19), []),
    (many(20), ["MANY_DIRECTORSHIPS"]),
    (many(30, end="2020-01-01"), []),                                   # all resigned
    (many(19) + many(5, start_at=200, status="dissolved"), []),         # dissolved is not current
    (many(9, status="dissolved", end=SHORT), []),
    (many(10, status="dissolved", end=SHORT), ["NOMINEE_DIRECTOR_PATTERN"]),
    (many(10, status="dissolved", end="2020-01-01"), []),               # no short appointments
    (many(5) + many(5, start_at=200, status="dissolved", end=SHORT), []),  # exactly half
    # 20 companies, all dissolved: 5 short is exactly 25%, 4 is below
    (many(15, status="dissolved") + many(5, 200, status="dissolved", end=SHORT),
     ["NOMINEE_DIRECTOR_PATTERN"]),
    (many(16, status="dissolved") + many(4, 200, status="dissolved", end=SHORT), []),
    (many(20) + many(30, 200, status="dissolved", end=SHORT),
     ["NOMINEE_DIRECTOR_PATTERN", "MANY_DIRECTORSHIPS"]),
])
def test_officer_pattern_thresholds(items, expected):
    result = check(items)
    assert codes(result) == expected
    severity = {"NOMINEE_DIRECTOR_PATTERN": ("high", 25), "MANY_DIRECTORSHIPS": ("medium", 10)}
    for flag in result.flags:
        assert (flag["severity"], flag["points"]) == severity[flag["code"]]


@pytest.mark.parametrize("status, flagged", [
    ("active", True), ("open", True), (None, True), ("dissolved", False), ("liquidation", False),
])
def test_idv_is_not_raised_for_inactive_companies(status, flagged):
    person = officer(idv={"appointment_verification_statement_due_on": "2026-01-15"})
    result = OfficerChecks(FakeClient({"a": []}), {**SUBJECT, "company_status": status}, [person],
                           set(), TODAY)
    assert ("IDV_INCOMPLETE" in codes(result)) is flagged


def test_nominee_wording_and_merge():
    flag = check(many(13) + many(21, start_at=200, status="dissolved", end=SHORT),
                 officers=[officer("a"), officer("b")]).flags
    assert len(flag) == 1 and len(flag[0]["evidence"]) == 2 and flag[0]["points"] == 25
    assert flag[0]["reason"].startswith(
        "OFFICER a has 34 other appointments (13 current, 21 dissolved, 21 short); "
        "this pattern is often seen with nominee directors; OFFICER b has 34")


def test_kennedy_long_career_is_not_flagged():
    """117 companies, 56 dissolved, 8 short; only a few current (real case, Tesco PLC)."""
    items = (many(8) + many(49, 200, start="2005-01-01", end="2009-06-01") + many(8, 300, status="dissolved", end=SHORT)
             + many(48, 400, status="dissolved", start="2005-01-01", end="2009-06-01")
             + many(4, 500, status="liquidation", start="2005-01-01", end="2009-06-01"))
    result = check(items)
    summary = result.summaries[0]
    assert (summary["total"], summary["dissolved"], summary["short_appointments"], summary["current"]) == (
        117, 56, 8, 8)
    assert result.flags == []


def test_williamson_short_dissolved_appointments_are_flagged():
    """52 companies, 45 dissolved, 32 short, none current (real case, 16949589)."""
    items = (many(32, status="dissolved", end=SHORT) + many(13, 200, status="dissolved", end="2017-01-01")
             + many(6, 300, end="2017-01-01") + many(1, 400, status="liquidation", end="2017-01-01"))
    result = check(items)
    assert result.summaries[0]["current"] == 0
    assert codes(result) == ["NOMINEE_DIRECTOR_PATTERN"]


@pytest.mark.parametrize("items, flagged", [
    (many(4, start=NEW), False), (many(5, start=NEW), True),
    (many(5, start="2025-11-26"), True),    # exactly 12 months
    (many(5, start="2025-11-25"), False),
])
def test_many_new_appointments(items, flagged):
    result = check(items)
    assert codes(result) == (["MANY_NEW_APPOINTMENTS"] if flagged else [])
    if flagged:
        assert (result.flags[0]["severity"], result.flags[0]["points"]) == ("medium", 10)


def test_new_same_group_appointments_and_secretaries_do_not_count():
    items = many(5, start=NEW)
    assert check(items, group={items[0]["appointed_to"]["company_number"]}).flags == []
    assert check(items, officers=[officer(role="secretary")]).flags == []


def test_same_group_companies_do_not_count_towards_thresholds():
    items = many(20)
    assert check(items, group={items[0]["appointed_to"]["company_number"]}).flags == []


@pytest.mark.parametrize("role, flagged", [
    ("director", True), ("nominee-director", True), ("llp-member", True),
    ("llp-designated-member", True), ("secretary", False), ("nominee-secretary", False),
])
def test_nominee_pattern_is_for_directors_and_llp_members(role, flagged):
    found = codes(check(many(20, status="dissolved", end=SHORT), officers=[officer(role=role)]))
    assert ("NOMINEE_DIRECTOR_PATTERN" in found) is flagged
    assert ("MANY_DIRECTORSHIPS" in codes(check(many(20), officers=[officer(role=role)]))) is flagged


def test_thresholds_can_be_tuned():
    limits = copy.deepcopy(load_thresholds())
    limits["min_current_companies"] = 3
    assert codes(check(many(3), thresholds=limits)) == ["MANY_DIRECTORSHIPS"]


# ---------- Other flags ----------

@pytest.mark.parametrize("role, flagged", [
    ("corporate-director", True), ("corporate-secretary", True),
    ("corporate-llp-designated-member", True), ("director", False),
])
def test_corporate_director(role, flagged):
    result = check(officers=[officer(role=role, idv=None)])
    assert codes(result) == (["CORPORATE_DIRECTOR"] if flagged else [])
    if flagged:
        assert (result.flags[0]["severity"], result.flags[0]["points"]) == ("medium", 10)


@pytest.mark.parametrize("residences, flagged", [
    (["Spain", "United States"], True), (["Jersey"], True),
    (["Spain", "England"], False), (["Spain", None], False), (["Spain", "Somewhere"], False),
])
def test_all_directors_overseas(residences, flagged):
    result = check(officers=[officer(residence=r) for r in residences])
    assert codes(result) == (["ALL_DIRECTORS_OVERSEAS"] if flagged else [])
    if flagged:
        assert len(result.flags[0]["evidence"]) == len(residences)
        assert (result.flags[0]["severity"], result.flags[0]["points"]) == ("low", 5)


def test_overseas_not_raised_when_a_foreign_owner_is_flagged():
    people = [officer("a", residence="Spain"), officer("b", residence="Germany")]
    plain = OfficerChecks(FakeClient({}), SUBJECT, people, set(), TODAY)
    owned = OfficerChecks(FakeClient({}), SUBJECT, people, set(), TODAY, foreign_owner=True)
    assert "ALL_DIRECTORS_OVERSEAS" in codes(plain)
    assert "ALL_DIRECTORS_OVERSEAS" not in codes(owned)


def test_overseas_ignores_secretaries_and_needs_a_director():
    secretary = officer("b", role="secretary", residence="England")
    assert codes(check(officers=[officer(residence="Spain"), secretary])) == ["ALL_DIRECTORS_OVERSEAS"]
    assert codes(check(officers=[officer(role="secretary", residence="Spain")])) == []


@pytest.mark.parametrize("idv, status, flagged", [
    (True, "complete", False), (None, "not_provided", False), ({}, "not_provided", False),
    ({"appointment_verification_statement_due_on": "2026-11-25"}, "overdue", True),
    ({"appointment_verification_statement_due_on": "2026-11-26"}, "not_yet_due", False),  # due today
    ({"appointment_verification_statement_due_on": "2027-01-15"}, "not_yet_due", False),
    ({"appointment_verification_start_on": "2026-01-01",
      "appointment_verification_end_on": "2026-10-01"}, "incomplete", False),  # removed, no due date
    ({"appointment_verification_start_on": "2027-01-01"}, "incomplete", False),
])
def test_idv(idv, status, flagged):
    person = officer(idv=idv)
    assert rules.idv_status(person, TODAY)[0] == status
    result = check(officers=[person])
    assert codes(result) == (["IDV_INCOMPLETE"] if flagged else [])
    if flagged:
        assert (result.flags[0]["severity"], result.flags[0]["points"]) == ("medium", 8)
        assert "was due by 2026-11-25" in result.flags[0]["reason"]


def test_idv_is_only_for_directors():
    idv = {"appointment_verification_statement_due_on": "2026-01-15"}
    assert check(officers=[officer(role="secretary", idv=idv)]).flags == []


# ---------- Caps and missing data ----------

def test_officer_cap():
    result = check([appointment(2)], officers=[officer() for _ in range(26)])
    assert result.summaries[24]["total"] == 1 and result.summaries[25] is None
    assert result.notes == ["Appointments were checked for the first 25 of 26 active officers"]


def test_appointment_cap():
    result = check(many(501))
    assert (result.summaries[0]["total"], result.summaries[0]["capped"]) == (500, True)
    assert "Only 500 of 501 appointments" in result.notes[0]
    assert "has at least 500 current appointments" in result.flags[0]["reason"]


def test_group_lookup_cap():
    result = check(many(101, name="TESCO X LTD"))
    assert len(result.client.lookups) == 100
    assert "Same-group checks stopped after 100 company lookups" in result.notes


@pytest.mark.parametrize("links", [{}, None, {"officer": {"appointments": "/company/1"}}])
def test_missing_or_unexpected_link(links):
    result = check(officers=[officer(links=links)])
    assert result.summaries == [None]
    assert "not available" in result.notes[0]


def test_summary_is_json_serialisable_and_prints():
    items = [appointment(i) for i in range(2, 10)] + many(4, status="dissolved")
    result = check(items, group={"00000002", "00000003", "00000004"})
    json.dumps([result.summaries, result.flags])
    assert main.appointments_text(result.summaries[0]) == (
        "Other companies: 12 (8 active, 4 dissolved), 3 in the same group")
    assert main.appointments_text(None) == "Other companies: not checked"


# ---------- Client pagination ----------

class FakeSession:
    def __init__(self, total):
        self.total, self.calls = total, []

    def get(self, url, params=None, timeout=None):
        self.calls.append(params)
        start = params["start_index"]
        end = min(start + min(params["items_per_page"], 50), self.total)
        body = {"items": list(range(start, end)), "total_results": self.total}
        return type("Response", (), {"status_code": 200, "ok": True, "json": lambda self: body})()


@pytest.mark.parametrize("total, limit, items, calls", [
    (3, 500, 3, 1), (50, 500, 50, 1), (120, 500, 120, 3), (900, 500, 500, 10), (500, 500, 500, 10),
])
def test_appointments_pagination_and_cap(total, limit, items, calls):
    client = CompaniesHouseClient("test", "https://example.invalid")
    client.session = FakeSession(total)
    data = client.get_appointments("/officers/a/appointments", limit)
    assert data == {"items": list(range(items)), "total_results": total}
    assert client.call_count == calls
    client.get_appointments("/officers/a/appointments", limit)
    assert client.call_count == calls  # cached
