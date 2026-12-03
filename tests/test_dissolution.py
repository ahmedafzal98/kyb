"""How a dissolved company ended, from its filing history. No API calls are made."""
import pytest

from kyb.filings import dissolution_details
from kyb.service import build_report


class Client:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def __init__(self, items):
        self.items, self.calls = items, []

    def get_filing_history_page(self, number, categories, start, per_page=100):
        self.calls.append(categories)
        return {"items": self.items, "total_count": len(self.items)}


def item(type_, description, date="2026-09-01", tx="T"):
    return {"type": type_, "description": description, "date": date, "transaction_id": tx}


DISSOLVED = {"company_number": "15844177", "company_status": "dissolved", "date_of_cessation": "2026-09-01"}


@pytest.mark.parametrize("items, kind", [
    # Real sequences from Companies House
    ([item("GAZ2", "gazette-dissolved-compulsory"), item("GAZ1", "gazette-notice-compulsory")],
     "compulsory_strike_off"),
    ([item("GAZ2", "gazette-dissolved-compulsary")], "compulsory_strike_off"),   # their spelling
    ([item("GAZ2(A)", "gazette-dissolved-voluntary"), item("GAZ1(A)", "gazette-notice-voluntary"),
      item("DS01", "dissolution-application-strike-off-company")], "voluntary_strike_off"),
    # GAZ2 is also used after liquidation: the description decides
    ([item("GAZ2", "gazette-dissolved-liquidation"),
      item("LIQ14", "liquidation-voluntary-creditors-return-of-final-meeting")], "after_liquidation"),
    ([item("GAZ2", "gazette-dissolved-statutory-instrument")], "statutory_instrument"),
    ([item("DS01", "dissolution-application-strike-off-company")], "voluntary_strike_off"),
    ([], "unknown"),
])
def test_how_it_ended(items, kind):
    found = dissolution_details(Client(items), DISSOLVED)
    assert found["kind"] == kind
    assert found["date"] == "2026-09-01"


def test_link_to_the_final_notice():
    found = dissolution_details(Client([item("GAZ2", "gazette-dissolved-compulsory", tx="ABC")]), DISSOLVED)
    assert found["link"].endswith("/company/15844177/filing-history/ABC/document?format=pdf&download=0")
    assert "usually because it did not file" in found["description"]


def test_not_read_for_companies_that_are_not_dissolved():
    client = Client([])
    assert dissolution_details(client, {**DISSOLVED, "company_status": "liquidation"}) is None
    assert client.calls == []


def test_only_gazette_and_dissolution_filings_are_asked_for():
    client = Client([])
    dissolution_details(client, DISSOLVED)
    assert client.calls == ["gazette,dissolution"]


class ReportClient(Client):
    def get_company(self, number):
        return {"company_number": "15844177", "company_name": "X LTD", "company_status": "dissolved",
                "date_of_creation": "2024-08-01", "date_of_cessation": "2026-09-01"}

    def get_officers(self, number): return []
    def get_pscs(self, number): return []
    def get_psc_statements(self, number): return []
    def get_exemptions(self, number): return None


def test_report_has_the_cessation_date_and_dissolution_but_the_same_points():
    report = build_report("15844177", client=ReportClient([item("GAZ2", "gazette-dissolved-compulsory")]))
    assert report["company"]["date_of_cessation"] == "2026-09-01"
    assert report["company"]["dissolution"]["kind"] == "compulsory_strike_off"
    not_active = [f for f in report["red_flags"] if f["code"] == "NOT_ACTIVE"][0]
    assert (not_active["severity"], not_active["points"]) == ("hard_stop", 0)
