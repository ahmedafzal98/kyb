"""Tests for the KYB logic. Uses a fake client; no real API calls are made."""
import json

import pytest
from datetime import date

import main
from kyb.ownership import active_exemptions
from kyb.service import build_report, fetch_raw


class FakeClient:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def get_filing_history_page(self, number, categories, start, per_page=100):
        return None

    def __init__(self, company, officers=(), pscs=(), statements=(), exemptions=None):
        self.company, self.officers = company, list(officers)
        self.pscs, self.statements, self.exemptions = list(pscs), list(statements), exemptions

    def get_company(self, number): return self.company
    def get_officers(self, number): return self.officers
    def get_pscs(self, number): return self.pscs
    def get_psc_statements(self, number): return self.statements
    def get_exemptions(self, number): return self.exemptions
    def get_appointments(self, link, limit): return None


ACTIVE_COMPANY = {"company_number": "1", "company_name": "TEST LTD", "company_status": "active"}


def test_listed_company_is_exempt_not_red_flag():
    exemptions = {"exemptions": {"psc_exempt_as_trading_on_uk_regulated_market": {
        "exemption_type": "psc-exempt-as-trading-on-uk-regulated-market",
        "items": [{"exempt_from": "2018-06-18"}],
    }}}
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, exemptions=exemptions))
    assert report["ownership"]["end"] == "exemption"
    assert report["red_flags"] == []


def test_no_psc_no_statement_no_exemption_is_red_flag():
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY))
    assert report["ownership"]["end"] == "unexplained"
    assert [f["code"] for f in report["red_flags"]] == ["NO_PSC_UNEXPLAINED"]


def test_ceased_pscs_do_not_count():
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, pscs=[{"name": "A", "ceased_on": "2020-01-01"}]))
    assert report["ownership"]["end"] == "unexplained"


def test_resigned_officers_filtered():
    officers = [{"name": "A"}, {"name": "B", "resigned_on": "2020-01-01"}]
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, officers=officers, pscs=[{"name": "X"}]))
    assert [o["name"] for o in report["active_officers"]] == ["A"]
    assert report["total_officers"] == 2


def test_company_problems_are_flagged():
    company = {**ACTIVE_COMPANY, "company_status": "dissolved", "has_insolvency_history": True,
               "accounts": {"overdue": True}}
    report = build_report("1", client=FakeClient(company, pscs=[{"name": "X"}]))
    assert len(report["red_flags"]) == 3


def test_company_not_found():
    assert build_report("1", client=FakeClient(None)) is None


def test_expired_exemption_ignored():
    data = {"exemptions": {"x": {"items": [{"exempt_from": "2018-01-01", "exempt_to": "2020-01-01"}]}}}
    assert active_exemptions(data) == []


def test_minimal_profile_gives_safe_defaults_and_is_json_serialisable():
    report = build_report("1", client=FakeClient({"company_name": "X"}), today=date(2026, 11, 26))
    json.dumps(report)
    assert report["company"]["company_number"] == "1"
    assert report["company"]["age_months"] is None
    assert report["company"]["registered_office_address"] == ""
    assert report["company"]["sic_codes"] == []
    assert report["company"]["accounts"] == {"overdue": False, "next_due": None, "last_made_up_to": None}


def test_null_profile_fields_do_not_crash():
    keys = ("date_of_creation", "registered_office_address", "sic_codes", "accounts",
            "confirmation_statement", "previous_company_names", "links")
    report = build_report("1", client=FakeClient({**ACTIVE_COMPANY, **dict.fromkeys(keys)}))
    assert [f["code"] for f in report["red_flags"]] == ["NO_PSC_UNEXPLAINED"]


def test_company_summary_fields():
    company = {
        **ACTIVE_COMPANY, "type": "ltd", "date_of_creation": "2024-11-27", "sic_codes": ["62012"],
        "registered_office_address": {"address_line_1": "1 High Street", "locality": "London",
                                      "postal_code": "N1 1AA"},
        "accounts": {"overdue": False, "next_due": "2027-08-27",
                     "last_accounts": {"made_up_to": "2025-11-30"}},
        "confirmation_statement": {"overdue": False, "next_due": "2026-12-10"},
    }
    summary = build_report("1", client=FakeClient(company), today=date(2026, 11, 26))["company"]
    assert summary["age_months"] == 23
    assert summary["registered_office_address"] == "1 High Street, London, N1 1AA"
    assert summary["accounts"] == {
        "overdue": False, "next_due": "2027-08-27", "last_made_up_to": "2025-11-30"}
    assert summary["confirmation_statement"]["next_due"] == "2026-12-10"


def test_summary_prefers_non_deprecated_accounts_fields():
    company = {**ACTIVE_COMPANY, "accounts": {
        "overdue": False, "next_due": "2020-01-01",
        "next_accounts": {"overdue": True, "due_on": "2027-01-01"},
        "last_accounts": {"made_up_to": "2020-01-01", "period_end_on": "2026-01-01"},
    }}
    summary = build_report("1", client=FakeClient(company))["company"]
    assert summary["accounts"] == {
        "overdue": True, "next_due": "2027-01-01", "last_made_up_to": "2026-01-01"}


PERSON = {
    "name": "A", "nationality": "British", "country_of_residence": "England",
    "date_of_birth": {"day": 9, "month": 5, "year": 1980},
    "address": {"address_line_1": "SECRET ROAD"}, "links": {"self": "/SECRET"}, "etag": "SECRET",
    "identity_verification_details": {"preferred_name": "SECRET"},
}
OFFICER = {**PERSON, "officer_role": "director", "appointed_on": "2020-01-01"}
PSC = {**PERSON, "kind": "individual-person-with-significant-control", "notified_on": "2021-01-01",
       "name_elements": {"surname": "SECRET"},
       "natures_of_control": ["voting-rights-75-to-100-percent"]}
STATEMENT = {"statement": "s", "notified_on": "2021-01-01", "linked_psc_name": "SECRET"}


def test_report_keeps_only_allowed_personal_fields():
    client = FakeClient(ACTIVE_COMPANY, officers=[OFFICER], pscs=[PSC], statements=[STATEMENT])
    report = build_report("1", client=client)
    allowed = {"name": "A", "nationality": "British", "country_of_residence": "England",
               "date_of_birth": {"month": 5, "year": 1980}, "resigned_on": None}
    extra = {"identity_verification": "incomplete", "identity_verification_due_on": None,
             "appointments": None}
    assert report["active_officers"] == [
        {**allowed, **extra, "officer_id": None, "role": "director", "appointed_on": "2020-01-01"}]
    assert report["active_pscs"] == [
        {**allowed, "role": PSC["kind"], "appointed_on": "2021-01-01", "kind": PSC["kind"],
         "natures_of_control": ["voting-rights-75-to-100-percent"], "identification": None,
         "state_owner": False}]
    assert "SECRET" not in json.dumps(report)


def test_person_with_missing_fields_does_not_crash():
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, officers=[{}], pscs=[{}]))
    officer = report["active_officers"][0]
    assert officer["name"] is None and officer["appointments"] is None and officer["officer_id"] is None
    assert officer["identity_verification"] == "not_provided"
    assert report["active_pscs"][0]["natures_of_control"] == []


def test_fetch_raw_returns_api_data_unchanged():
    raw = fetch_raw("1", client=FakeClient(ACTIVE_COMPANY, officers=[OFFICER]))
    assert raw["company"] == ACTIVE_COMPANY
    assert raw["officers"] == [OFFICER]
    assert fetch_raw("1", client=FakeClient(None)) is None


def test_raw_flag_with_no_cache_prints_and_writes_nothing_to_disk(monkeypatch, capsys, tmp_path):
    client = FakeClient(ACTIVE_COMPANY, officers=[OFFICER])
    monkeypatch.setattr("main.create_client", lambda use_cache=True: client)
    monkeypatch.setattr("sys.argv", ["main.py", "check", "1", "--raw", "--no-cache"])
    monkeypatch.chdir(tmp_path)

    def no_files(*args, **kwargs):
        raise AssertionError("--raw must not open files")

    monkeypatch.setattr("builtins.open", no_files)
    assert main.main() == 0
    assert json.loads(capsys.readouterr().out)["officers"] == [OFFICER]
    assert list(tmp_path.iterdir()) == []


def test_corporate_psc_keeps_identification_but_not_address():
    identification = {"legal_form": "Ltd", "legal_authority": "UK", "country_registered": "England",
                      "place_registered": "Companies House", "registration_number": "00000002"}
    psc = {"name": "P", "kind": "corporate-entity-person-with-significant-control",
           "address": {"address_line_1": "SECRET"},
           "identification": {**identification, "unexpected": "SECRET"}}
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, pscs=[psc]))
    assert report["active_pscs"][0]["identification"] == identification
    assert "SECRET" not in json.dumps(report)


FOREIGN_PSC = {"name": "Parent Gmbh", "kind": "corporate-entity-person-with-significant-control",
               "identification": {"country_registered": "Germany", "place_registered": "Germany",
                                  "legal_authority": "German"}}
OVERSEAS = {"name": "D", "officer_role": "director", "country_of_residence": "Germany"}


@pytest.mark.parametrize("pscs, overseas_flag", [
    ([FOREIGN_PSC], False),
    ([{**FOREIGN_PSC, "identification": {**FOREIGN_PSC["identification"], "country_registered": "Belize"}}], False),
    ([{"name": "P", "kind": "individual-person-with-significant-control"}], True),
])
def test_overseas_directors_with_and_without_a_foreign_owner(pscs, overseas_flag):
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, officers=[OVERSEAS], pscs=pscs))
    codes = [f["code"] for f in report["red_flags"]]
    assert ("ALL_DIRECTORS_OVERSEAS" in codes) is overseas_flag


def test_officer_id_comes_from_the_appointments_link():
    officer = {**OFFICER, "links": {"officer": {"appointments": "/officers/pBmO1uEy-ij_10/appointments"}}}
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, officers=[officer]))
    assert report["active_officers"][0]["officer_id"] == "pBmO1uEy-ij_10"
