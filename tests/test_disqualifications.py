"""Disqualified directors check, with fixtures shaped like the Companies House API."""
from datetime import date

from kyb.client import CompaniesHouseError
from kyb.disqualifications import DisqualificationChecks, reason_text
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
        self.searches, self.details = [], []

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


def test_secretaries_corporate_directors_and_people_without_birth_date_are_skipped():
    client = RegisterClient([])
    run(client, officers=[{**DIRECTOR, "officer_role": "secretary"},
                          {"name": "ACME LTD", "officer_role": "corporate-director"},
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
