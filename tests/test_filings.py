"""Tests for filing history, the timeline and RAPID_CHANGES. No API calls are made."""
import json
from datetime import date

import pytest

import main
from kyb import risk, rules
from kyb.client import CompaniesHouseClient
from kyb.filings import CATEGORIES, build_timeline, pair_replacements, to_event
from kyb.thresholds import load_thresholds

TODAY = date(2026, 11, 27)
LIMITS = load_thresholds()["rapid_changes"]
COMPANY = {"company_number": "00000001", "date_of_creation": "2010-01-01"}


def filing(type_, when="2026-06-01", category="officers", subcategory=None, tx="T1", **values):
    item = {"type": type_, "date": when, "category": category, "transaction_id": tx,
            "description_values": values or None}
    if subcategory:
        item["subcategory"] = subcategory
    return item


def event(when, group="officers", kind="director_appointed"):
    return {"date": when, "kind": kind, "group": group, "description": kind, "link": "L"}


# ---------- Mapping ----------

@pytest.mark.parametrize("type_, kind", [
    ("AP01", "director_appointed"), ("AP02", "director_appointed"), ("AP03", "secretary_appointed"),
    ("AP04", "secretary_appointed"), ("TM01", "director_left"), ("TM02", "secretary_left"),
    ("LLAP01", "director_appointed"), ("LLTM01", "director_left"),
    ("PSC01", "owner_added"), ("PSC02", "owner_added"), ("PSC03", "owner_added"),
    ("SLPPSC01", "owner_added"), ("PSC07", "owner_removed"), ("LLPSC07", "owner_removed"),
    ("PSC08", "owner_changed"), ("PSC09", "owner_changed"),
    ("AD01", "address_changed"), ("LLAD01", "address_changed"), ("RP05", "address_changed"),
    ("CERTNM", "name_changed"), ("288a", "director_appointed"), ("288b", "director_left"),
    ("287", "address_changed"),
])
def test_significant_filing_types(type_, kind):
    assert to_event(filing(type_), "1")["kind"] == kind


@pytest.mark.parametrize("type_", [
    "CH01", "CH02", "CH03", "CH04",          # an officer's own details, such as a home address
    "PSC04", "PSC05", "PSC06",               # an owner's own details
    "RP09", "RP10",                          # default service address for a person
    "AA", "CS01", "SH01", "MR01", "AD02", "AD03", "AD04", "NM01", "CONNOT", "RESOLUTIONS",
    "NEWINC", "",
])
def test_other_filing_types_are_not_significant(type_):
    assert to_event(filing(type_), "1") is None


def test_corrections_are_not_new_events():
    assert to_event(filing("RP04AP01", subcategory="document-replacement"), "1") is None
    assert to_event(filing("AP01", subcategory="document-replacement"), "1") is None


def test_event_uses_the_date_of_the_change_and_a_link():
    found = to_event(filing("AP01", when="2026-11-09", tx="ABC", officer_name="A Person",
                            appointment_date="2026-11-01"), "00445790")
    assert found == {
        "date": "2026-11-01", "kind": "director_appointed", "group": "officers",
        "description": "Director appointed: A Person", "filing_type": "AP01", "filed_on": "2026-11-09",
        "link": "https://find-and-update.company-information.service.gov.uk/company/00445790/"
                "filing-history/ABC/document?format=pdf&download=0",
    }


def test_event_without_values_uses_the_filing_date():
    assert to_event(filing("AD01", when="2026-03-03"), "1")["date"] == "2026-03-03"
    assert to_event({"type": "AD01"}, "1") is None   # no date at all


def test_descriptions():
    moved = filing("AD01", category="address", new_address="1 High Street, London")
    assert to_event(moved, "1")["description"] == "Registered office moved: 1 High Street, London"
    name = filing("CERTNM", category="change-of-name",
                  description="Company name changed old name LIMITED\\certificate issued on 30/10/14")
    assert to_event(name, "1")["description"] == "Company name changed: previously old name LIMITED"


# ---------- Timeline ----------

class FakeClient:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def __init__(self, pages):
        self.pages, self.calls = pages, []

    def get_filing_history_page(self, number, categories, start, per_page=100):
        self.calls.append((categories, start, per_page))
        return self.pages.get(start)


def page(items, total):
    return {"items": items, "total_count": total}


def test_timeline_newest_first_and_only_the_last_24_months():
    items = [filing("AP01", "2026-10-01", tx="a"), filing("TM01", "2025-01-01", tx="b"),
             filing("AD01", "2024-11-27", tx="c"),      # exactly 24 months: in
             filing("AD01", "2024-11-26", tx="d"),      # one day more: out
             filing("CH01", "2026-09-01", tx="e")]
    timeline = build_timeline(FakeClient({0: page(items, 5)}), COMPANY, TODAY, LIMITS)
    assert [e["date"] for e in timeline["events"]] == ["2026-10-01", "2025-01-01", "2024-11-27"]
    assert timeline["capped"] is False


def test_timeline_asks_only_for_relevant_categories():
    client = FakeClient({0: page([], 0)})
    build_timeline(client, COMPANY, TODAY, LIMITS)
    assert client.calls == [(CATEGORIES, 0, 100)]


@pytest.mark.parametrize("data", [None, page([], 0), {}])
def test_empty_history_and_404(data):
    timeline = build_timeline(FakeClient({0: data}), COMPANY, TODAY, LIMITS)
    assert (timeline["events"], timeline["capped"], timeline["pages_read"]) == ([], False, 1)


def recent_page(start, count=100):
    # A different director each time: identical filings would be merged into one event
    return page([filing("AP01", "2026-06-01", tx=f"t{start + i}", officer_name=f"Director {start + i}")
                 for i in range(count)], 1000)


def test_page_cap():
    client = FakeClient({0: recent_page(0), 100: recent_page(100), 200: recent_page(200)})
    timeline = build_timeline(client, COMPANY, TODAY, LIMITS)
    assert [c[1] for c in client.calls] == [0, 100]
    assert (timeline["capped"], timeline["pages_read"], len(timeline["events"])) == (True, 2, 200)


def test_paging_stops_once_filings_are_older_than_24_months():
    old = page([filing("AP01", "2026-06-01")] * 99 + [filing("AP01", "2020-01-01")], 1000)
    client = FakeClient({0: old, 100: recent_page(100)})
    timeline = build_timeline(client, COMPANY, TODAY, LIMITS)
    assert len(client.calls) == 1 and timeline["capped"] is False


def test_paging_reads_the_second_page_when_needed():
    client = FakeClient({0: recent_page(0), 100: page([filing("AD01", "2026-01-01")], 101)})
    timeline = build_timeline(client, COMPANY, TODAY, LIMITS)
    assert len(client.calls) == 2 and timeline["capped"] is False and len(timeline["events"]) == 101


def test_client_filing_history_goes_through_the_cached_client():
    client = CompaniesHouseClient("k", "https://example.invalid")
    seen = []
    client._get = lambda endpoint, params: seen.append((endpoint, params)) or {"items": []}
    client.get_filing_history_page("00000001", CATEGORIES, 100, 100)
    assert seen == [("/company/00000001/filing-history",
                     {"category": CATEGORIES, "items_per_page": 100, "start_index": 100})]


# ---------- RAPID_CHANGES ----------

def flag(events, created=date(2010, 1, 1)):
    return rules.rapid_changes(events, created, LIMITS)


def test_three_events_of_one_kind_do_not_flag():
    assert flag([event("2026-06-01"), event("2026-06-10"), event("2026-06-20", kind="director_left")]) is None


def test_three_events_of_two_kinds_within_90_days_flag():
    found = flag([event("2026-06-01"), event("2026-06-10", "address", "address_changed"),
                  event("2026-08-29", "owners", "owner_added")])          # 89 days after the first
    assert (found["code"], found["severity"], found["points"]) == ("RAPID_CHANGES", "medium", 15)
    assert found["reason"] == ("3 significant changes within 90 days (2026-06-01 to 2026-08-29): "
                               "1 officer change, 1 address change, 1 owner change")
    assert [e["value"]["date"] for e in found["evidence"]] == ["2026-06-01", "2026-06-10", "2026-08-29"]
    assert all(set(e["value"]) == {"date", "kind", "description", "link"} for e in found["evidence"])


def test_events_spread_over_more_than_90_days_do_not_flag():
    assert flag([event("2026-06-01"), event("2026-06-10", "address", "address_changed"),
                 event("2026-08-30", "owners", "owner_added")]) is None    # 90 days after the first


def test_two_events_do_not_flag():
    assert flag([event("2026-06-01"), event("2026-06-02", "address", "address_changed")]) is None


def test_first_30_days_after_incorporation_are_ignored():
    events = [event("2026-03-01"), event("2026-03-10", "address", "address_changed"),
              event("2026-03-30", "owners", "owner_added")]
    assert flag(events, created=date(2026, 3, 1)) is None              # all within 30 days
    assert flag(events, created=date(2026, 1, 1)) is not None
    later = events + [event("2026-03-31", "name", "name_changed")]     # day 30 counts
    assert flag(later, created=date(2026, 3, 1)) is None               # only one counted event
    assert flag([*later, event("2026-04-01"), event("2026-04-02", "address", "address_changed")],
                created=date(2026, 3, 1))["reason"].startswith("3 significant changes")


def test_the_busiest_window_is_reported():
    events = [event(d) for d in ("2026-01-01", "2026-01-02")] + [
        event("2026-01-03", "address", "address_changed"),
        event("2026-07-01"), event("2026-07-02"), event("2026-07-03", "owners", "owner_added"),
        event("2026-07-04", "name", "name_changed")]
    assert flag(events)["reason"].startswith("4 significant changes within 90 days (2026-07-01")


def test_empty_history_does_not_flag():
    assert flag([]) is None and rules.rapid_changes([], None, LIMITS) is None


def test_rapid_changes_explanation_and_cli(capsys):
    found = flag([event("2026-06-01"), event("2026-06-10", "address", "address_changed"),
                  event("2026-07-01", "owners", "owner_added")])
    assert risk.clause(found) == "it had 3 significant changes between 2026-06-01 and 2026-07-01"
    json.dumps(found)


def test_report_timeline_and_cli_shows_the_10_most_recent(capsys):
    from kyb.service import build_report
    from tests.test_risk import FakeClient as ReportClient

    class Client(ReportClient):
        def get_filing_history_page(self, number, categories, start, per_page=100):
            items = [filing("AP01", f"2026-{m:02d}-01", tx=f"t{m}", officer_name=f"Person {m}")
                     for m in range(1, 13)] + [filing("AD01", "2026-05-15", category="address", tx="x")]
            return page(items, len(items))

    report = build_report("1", client=Client(), today=TODAY)
    # 2026-12-01 is after today, so it is left out
    assert len(report["timeline"]["events"]) == 12
    main.print_report(report)
    out = capsys.readouterr().out
    section = out.split("Recent changes")[1].split("Ownership chain")[0]
    lines = [l for l in section.splitlines() if l.startswith(" - ")]
    assert len(lines) == 10
    assert lines[0].startswith(" - 2026-11-01 | director appointed | Director appointed: Person 11")
    # The company was formed on 2026-08-27: after its first 30 days there are only two
    # changes, both of officers, so this is not RAPID_CHANGES
    assert "RAPID_CHANGES" not in out


# ---------- Replacements ----------

def mapped(*items):
    return [to_event(i, "1") for i in items]


def test_one_removal_and_one_addition_on_the_same_day_are_one_replacement():
    events = pair_replacements(mapped(
        filing("TM01", tx="r", officer_name="Old Person", termination_date="2026-06-01"),
        filing("AP01", tx="a", officer_name="New Person", appointment_date="2026-06-01")))
    assert len(events) == 1
    assert events[0]["kind"] == "director_replaced"
    assert events[0]["description"] == "Director replaced: Old Person left, New Person joined"
    assert len(events[0]["links"]) == 2


def test_owner_replacement():
    events = pair_replacements(mapped(
        filing("PSC07", category="persons-with-significant-control", cessation_date="2026-07-28"),
        filing("PSC02", category="persons-with-significant-control", notification_date="2026-07-28")))
    assert [(e["kind"], e["description"]) for e in events] == [("owner_replaced", "Owner replaced")]


def test_two_additions_and_one_removal_on_the_same_day():
    events = pair_replacements(mapped(
        filing("AP01", tx="a1", appointment_date="2026-06-22"),
        filing("AP01", tx="a2", appointment_date="2026-06-22"),
        filing("TM01", tx="r1", termination_date="2026-06-22")))
    assert sorted(e["kind"] for e in events) == ["director_appointed", "director_replaced"]


def test_replacement_on_different_days_is_not_a_pair():
    events = pair_replacements(mapped(filing("TM01", termination_date="2026-06-01"),
                                      filing("AP01", appointment_date="2026-06-02")))
    assert sorted(e["kind"] for e in events) == ["director_appointed", "director_left"]


def test_removal_and_addition_in_different_groups_are_not_a_pair():
    events = pair_replacements(mapped(
        filing("TM01", termination_date="2026-06-01"),
        filing("PSC01", category="persons-with-significant-control", notification_date="2026-06-01")))
    assert sorted(e["kind"] for e in events) == ["director_left", "owner_added"]


def test_director_and_secretary_on_the_same_day_pair_by_role_first():
    events = pair_replacements(mapped(
        filing("TM02", tx="s-", termination_date="2026-04-22"), filing("AP03", tx="s+", appointment_date="2026-04-22"),
        filing("TM01", tx="d-", termination_date="2026-04-22"), filing("AP01", tx="d+", appointment_date="2026-04-22")))
    assert sorted(e["kind"] for e in events) == ["director_replaced", "secretary_replaced"]
    mixed = pair_replacements(mapped(filing("TM02", termination_date="2026-04-22"),
                                     filing("AP01", appointment_date="2026-04-22")))
    assert [e["kind"] for e in mixed] == ["officer_replaced"]


def test_a_replacement_counts_as_one_event_for_rapid_changes():
    events = pair_replacements(mapped(
        filing("TM01", termination_date="2026-06-01"), filing("AP01", appointment_date="2026-06-01"),
        filing("AD01", category="address", change_date="2026-06-10")))
    assert flag(events) is None                    # 2 events, not 3
    events += mapped(filing("PSC01", category="persons-with-significant-control",
                            notification_date="2026-06-20"))
    assert flag(events)["reason"].startswith("3 significant changes")


def test_timeline_shows_a_replacement_as_one_line():
    items = [filing("TM01", tx="r", officer_name="Old", termination_date="2026-06-01"),
             filing("AP01", tx="a", officer_name="New", appointment_date="2026-06-01")]
    timeline = build_timeline(FakeClient({0: page(items, 2)}), COMPANY, TODAY, LIMITS)
    assert [e["description"] for e in timeline["events"]] == ["Director replaced: Old left, New joined"]


# ---------- Listed groups ----------

THREE = [event("2026-06-01"), event("2026-06-10", "address", "address_changed"),
         event("2026-07-01", "owners", "owner_added")]


def test_not_listed_is_medium():
    found = rules.rapid_changes(THREE, date(2010, 1, 1), LIMITS, listed_group=False)
    assert (found["severity"], found["points"]) == ("medium", 15)
    assert "listed group" not in found["reason"]


def test_listed_group_is_info_with_reason_and_evidence():
    found = rules.rapid_changes(THREE, date(2010, 1, 1), LIMITS, listed_group=True)
    assert (found["severity"], found["points"]) == ("info", 0)
    assert found["reason"].endswith(
        "(listed group: board and ownership changes are publicly regulated)")
    assert len(found["evidence"]) == 3


class ListedClient:
    """A company with three changes; `owner_listed` decides where the listing is."""
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None


    def __init__(self, self_listed=False, owner_listed=False):
        self.self_listed, self.owner_listed = self_listed, owner_listed

    def get_company(self, number):
        return {"company_number": number, "company_name": f"CO {number}", "company_status": "active",
                "date_of_creation": "2000-01-01"}

    def get_officers(self, number): return []
    def get_psc_statements(self, number): return []

    def get_pscs(self, number):
        if number == "00000001" and not self.self_listed:
            return [{"kind": "corporate-entity-person-with-significant-control", "name": "CO 00000002",
                     "identification": {"country_registered": "England",
                                        "place_registered": "Companies House",
                                        "registration_number": "00000002"}}]
        return []

    def get_exemptions(self, number):
        listed = (number == "00000001" and self.self_listed) or (number == "00000002" and self.owner_listed)
        return {"exemptions": {"x": {"exemption_type": "psc-exempt-as-trading-on-uk-regulated-market",
                                     "items": [{"exempt_from": "2018-01-01"}]}}} if listed else None

    def get_filing_history_page(self, number, categories, start, per_page=100):
        items = [filing("AP01", appointment_date="2026-06-01", tx="1"),
                 filing("AD01", category="address", change_date="2026-06-10", tx="2"),
                 filing("PSC02", category="persons-with-significant-control",
                        notification_date="2026-07-01", tx="3")]
        return page(items, 3) if number == "00000001" else page([], 0)


@pytest.mark.parametrize("client, severity", [
    (ListedClient(self_listed=True), "info"),          # the company itself is listed
    (ListedClient(owner_listed=True), "info"),         # owned by a listed group
    (ListedClient(), "medium"),                        # not listed: chain ends unexplained
])
def test_listed_groups_in_the_report(client, severity):
    from kyb.service import build_report
    report = build_report("00000001", client=client, today=TODAY)
    found = [f for f in report["red_flags"] if f["code"] == "RAPID_CHANGES"]
    assert len(found) == 1 and found[0]["severity"] == severity
    assert any("existing owner's details are not counted" in item for item in report["limitations"])
