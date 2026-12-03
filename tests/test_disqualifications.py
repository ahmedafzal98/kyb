"""Disqualified directors check, with fixtures shaped like the Companies House API."""
import json
from datetime import date
from pathlib import Path

from kyb.client import CompaniesHouseError
from kyb.disqualifications import DisqualificationChecks, _birth, reason_text
from kyb.thresholds import load_thresholds
from tests.test_service import ACTIVE_COMPANY, FakeClient
from kyb.service import build_report

TODAY = date(2026, 12, 3)
LIMITS = {"current_points": 50, "ended_points": 15, "search_results": 20}

DIRECTOR = {"name": "SMITH, John Paul", "officer_role": "director",
            "date_of_birth": {"month": 5, "year": 1970}}
OWNER = {"name": "Mr John Paul Smith", "kind": "individual-person-with-significant-control",
         "date_of_birth": {"month": 5, "year": 1970}}


def hit(dob="1970-05-12", title="John Paul SMITH", officer_id="abc123"):
    return {"title": title, "date_of_birth": dob, "kind": "searchresults#disqualified-officer",
            "links": {"self": f"/disqualified-officers/natural/{officer_id}"}}


def record(until):
    return {"forename": "John", "surname": "SMITH", "disqualifications": [{
        "disqualified_from": "2020-03-01", "disqualified_until": until,
        "reason": {"act": "company-directors-disqualification-act-1986", "section": "6",
                   "description_identifier": "order-or-undertaking-and-reason"},
        "undertaken_on": "2020-02-10",
        "company_names": ["FAILED TRADING LTD"]}]}


class RegisterClient:
    def __init__(self, items=(), detail=None, error=False):
        self.items, self.detail, self.error = list(items), detail, error
        self.searches, self.details, self.corporate_details = [], [], []

    def get_disqualified_corporate_officer(self, officer_id):
        self.corporate_details.append(officer_id)
        return self.detail

    def search_disqualified_officers(self, name, limit=20):
        if self.error:
            raise CompaniesHouseError("HTTP 500")
        self.searches.append(name)
        return self.items

    def get_disqualified_officer(self, officer_id):
        self.details.append(officer_id)
        return self.detail


def run(client, officers=(DIRECTOR,), pscs=()):
    return DisqualificationChecks(client, list(officers), list(pscs), TODAY, LIMITS)


def test_current_disqualification_is_high_with_dates_reason_and_link():
    checks = run(RegisterClient([hit()], record("2030-03-01")))
    [flag] = checks.flags
    assert (flag["code"], flag["severity"], flag["points"]) == ("DIRECTOR_DISQUALIFIED", "high", 50)
    reason = flag["reason"]
    assert "possible match: same name and birth month/year" in reason
    assert "2020-03-01" in reason and "2030-03-01" in reason
    assert "unfit conduct as a director of an insolvent company (CDDA 1986, s6), by undertaking" in reason
    assert "https://find-and-update.company-information.service.gov.uk/disqualified-officers/natural/abc123" in reason
    assert "same person" not in reason
    case = flag["evidence"][0]
    assert flag["evidence"][0]["field"] == "disqualification"
    assert case["value"]["disqualifications"][0]["company_names"] == ["FAILED TRADING LTD"]
    assert case["value"]["name"] == "SMITH, John Paul"


def test_ended_disqualification_is_medium():
    [flag] = run(RegisterClient([hit()], record("2024-03-01"))).flags
    assert (flag["code"], flag["severity"], flag["points"]) == ("DIRECTOR_PREVIOUSLY_DISQUALIFIED", "medium", 15)
    assert "possible match" in flag["reason"]


def test_name_only_match_is_not_flagged_and_not_fetched():
    client = RegisterClient([hit(dob="1970-06-12")], record("2030-03-01"))
    checks = run(client)
    assert checks.flags == [] and client.details == []


def test_different_name_or_no_results_is_not_flagged():
    assert run(RegisterClient([])).flags == []
    assert run(RegisterClient([hit(title="John SMITHSON")], record("2030-03-01"))).flags == []


def test_director_who_is_also_an_owner_is_searched_once():
    client = RegisterClient([])
    checks = run(client, pscs=[OWNER])
    assert client.searches == ["John Paul SMITH"]
    assert checks.summary == {"checked": True, "people_checked": 1, "notes": []}


def test_secretaries_and_people_without_birth_date_are_skipped():
    client = RegisterClient([])
    run(client, officers=[{**DIRECTOR, "officer_role": "secretary"},
                          {"name": "ACME LTD", "officer_role": "corporate-secretary"},
                          {**DIRECTOR, "date_of_birth": None}])
    assert client.searches == []


def test_api_error_marks_check_as_not_done():
    checks = run(RegisterClient(error=True))
    assert checks.summary["checked"] is False and checks.flags == []


def test_reason_text_shows_the_act_section_next_to_the_plain_text():
    cdda = "company-directors-disqualification-act-1986"
    assert reason_text({"reason": {"act": cdda, "section": "2"}}) == \
        "conviction of an indictable offence (CDDA 1986, s2)"
    # A section without a plain-English description still shows its reference
    assert reason_text({"reason": {"act": cdda, "section": "9A"}}) == \
        "Company Directors Disqualification Act 1986 (CDDA 1986, s9A)"
    assert reason_text({"reason": {"act": "company-directors-disqualification-northern-ireland-order-2002",
                                   "article": "9"}}) == \
        "Company Directors Disqualification (Northern Ireland) Order 2002 (CDDO (NI) 2002, art9)"


def test_report_includes_flag_and_summary():
    class Client(FakeClient):
        def search_disqualified_officers(self, name, limit=20): return [hit()]
        def get_disqualified_officer(self, officer_id): return record("2030-03-01")

    report = build_report("1", client=Client(ACTIVE_COMPANY, officers=[DIRECTOR]), today=TODAY)
    assert "DIRECTOR_DISQUALIFIED" in [f["code"] for f in report["red_flags"]]
    assert report["disqualifications"]["checked"] is True
    assert report["risk"]["level"] == "High"


# ---------- Corporate directors and corporate owners ----------

CORPORATE_DIRECTOR = {"name": "ACME HOLDINGS LIMITED", "officer_role": "corporate-director"}
CORPORATE_OWNER = {"name": "Acme Holdings Ltd", "kind": "corporate-entity-person-with-significant-control"}


def company_hit(title="ACME HOLDINGS LTD", officer_id="corp9"):
    return {"title": title, "kind": "searchresults#disqualified-officer",
            "links": {"self": f"/disqualified-officers/corporate/{officer_id}"}}


def company_record(until):
    return {"name": "ACME HOLDINGS LTD", "company_number": "01234567", "disqualifications": [{
        "disqualified_from": "2023-01-01", "disqualified_until": until,
        "reason": {"act": "company-directors-disqualification-act-1986", "section": "8"},
        "company_names": ["ACME TRADING LTD"]}]}


def test_corporate_director_current_match_says_same_name_only():
    client = RegisterClient([company_hit()], company_record("2031-01-01"))
    [flag] = run(client, officers=[CORPORATE_DIRECTOR]).flags
    assert (flag["code"], flag["points"]) == ("DIRECTOR_DISQUALIFIED", 50)
    assert "possible match: same name with" in flag["reason"]
    assert "birth" not in flag["reason"]
    assert "(CDDA 1986, s8)" in flag["reason"]
    assert "https://find-and-update.company-information.service.gov.uk/disqualified-officers/corporate/corp9" \
        in flag["reason"]
    value = flag["evidence"][0]["value"]
    assert (value["role"], value["subject_kind"], value["match_basis"]) == \
        ("a corporate director", "company", "possible match: same name")
    assert client.corporate_details == ["corp9"] and client.details == []


def test_corporate_owner_ended_disqualification_is_medium():
    checks = run(RegisterClient([company_hit()], company_record("2024-01-01")), officers=[],
                 pscs=[CORPORATE_OWNER])
    [flag] = checks.flags
    assert (flag["code"], flag["severity"], flag["points"]) == ("DIRECTOR_PREVIOUSLY_DISQUALIFIED", "medium", 15)
    assert flag["evidence"][0]["value"]["role"] == "a corporate owner"


def test_disqualification_with_no_end_date_counts_as_current():
    sanctioned = company_record(None)
    sanctioned["disqualifications"][0]["reason"] = {"act": "company-directors-disqualification-act-1986",
                                                    "section": "3A"}
    [flag] = run(RegisterClient([company_hit()], sanctioned), officers=[CORPORATE_DIRECTOR]).flags
    assert flag["code"] == "DIRECTOR_DISQUALIFIED"
    assert "until no end date given" in flag["reason"] and "(CDDA 1986, s3A)" in flag["reason"]
    [person_flag] = run(RegisterClient([hit()], record(None))).flags
    assert person_flag["code"] == "DIRECTOR_DISQUALIFIED"


def test_company_name_must_match_exactly_after_normalising():
    client = RegisterClient([company_hit("ACME HOLDINGS (UK) LTD"), company_hit("ACME LTD")],
                            company_record("2031-01-01"))
    assert run(client, officers=[CORPORATE_DIRECTOR]).flags == []
    assert client.corporate_details == []


def test_person_register_entries_are_ignored_for_a_company_and_the_reverse():
    # A person's entry with the company's name, and a company's entry with the person's name
    company_side = RegisterClient([hit(title="ACME HOLDINGS LIMITED")], company_record("2031-01-01"))
    assert run(company_side, officers=[CORPORATE_DIRECTOR]).flags == []
    person_side = RegisterClient([company_hit(title="John Paul SMITH")], record("2030-03-01"))
    assert run(person_side).flags == []


def test_corporate_director_that_is_also_an_owner_is_searched_once():
    client = RegisterClient([])
    checks = run(client, officers=[CORPORATE_DIRECTOR], pscs=[CORPORATE_OWNER])
    assert client.searches == ["ACME HOLDINGS LIMITED"]
    assert checks.summary["people_checked"] == 1


# ---------- Regression: 07900125, saved real responses (addresses removed) ----------

REAL = Path(__file__).resolve().parent / "fixtures" / "disqualified_07900125"


def real(name):
    return json.loads((REAL / f"{name}.json").read_text(encoding="utf-8"))


class SavedRegisterClient(FakeClient):
    """Companies House as it answered for ANDREWS ESTATES LIMITED (07900125)."""

    def __init__(self):
        super().__init__(real("company"), officers=real("officers")["items"], pscs=real("pscs")["items"])
        self.limits = []

    def search_disqualified_officers(self, name, limit=50):
        self.limits.append(limit)
        assert name == "Andrew Stephen SMITH"
        return real("search")["items"][:limit]

    def get_disqualified_officer(self, officer_id):
        return real("officer") if officer_id == "WMueAItKVhAQjtcg6D8iIZkguPw" else None


def test_register_timestamps_are_read_as_dates():
    # The register gives birth dates as '1982-03-02T00:00:00', not '1982-03-02'
    assert real("search")["items"][0]["date_of_birth"] == "1982-03-02T00:00:00"
    assert _birth("1982-03-02T00:00:00") == (1982, 3)


def test_07900125_director_on_the_register_is_flagged():
    client = SavedRegisterClient()
    report = build_report("07900125", client=client, today=TODAY)
    [flag] = [f for f in report["red_flags"] if f["code"].startswith("DIRECTOR_")
              and "DISQUALIFIED" in f["code"]]
    assert (flag["code"], flag["points"]) == ("DIRECTOR_DISQUALIFIED", 50)
    value = flag["evidence"][0]["value"]
    assert value["officer_id"] == "WMueAItKVhAQjtcg6D8iIZkguPw"
    assert value["role"] == "a director and an owner"  # searched once, for both records
    [period] = value["disqualifications"]
    assert (period["from"], period["until"], period["current"]) == ("2022-09-07", "2029-09-06", True)
    assert "(CDDA 1986, s7), by undertaking" in period["reason"]
    assert report["disqualifications"] == {"checked": True, "people_checked": 1, "notes": []}
    assert client.limits == [50]


def test_search_results_limit_is_50():
    assert load_thresholds()["disqualifications"]["search_results"] == 50
