"""Owner jurisdictions for every kind of owner, timeline duplicates, insolvency filings, the
PLC note and sanctions wording. No network calls."""
from datetime import date

import pytest

from kyb import risk, rules
from kyb.filings import merge_duplicates, build_timeline
from kyb.jurisdictions import is_state_owner, residence
from kyb.ownership import walk
from kyb.service import FOREIGN_OWNER_FLAGS, kind_is_state_owner, psc_summary
from tests.test_ownership import build, corporate, num, person

TODAY = date(2026, 11, 27)
IRAN_GOVERNMENT = {
    "kind": "legal-person-person-with-significant-control",
    "name": "Government Of The Islamic Republic Of Iran",
    "identification": {"legal_form": "National Government",
                       "legal_authority": "Law Of The Islamic Republic Of Iran"},
    "address": {"country": "Islamic Republic Of Iran"},
    "natures_of_control": ["ownership-of-shares-75-to-100-percent"],
}


def legal_person(name="Example Trust Body", legal_authority=None, legal_form="Statutory body",
                 country=None):
    record = {"kind": "legal-person-person-with-significant-control", "name": name,
              "identification": {"legal_form": legal_form, "legal_authority": legal_authority}}
    if country:
        record["address"] = {"country": country}
    return record


def codes(flags):
    return [f["code"] for f in flags]


def flag(flags, code):
    return next(f for f in flags if f["code"] == code)


# ---------- 1a. Legal-person owners ----------

def test_government_of_iran_is_a_high_risk_owner_and_a_state_owner():
    root, flags = build({num(1): [IRAN_GOVERNMENT]})
    assert sorted(codes(flags)) == ["HIGH_RISK_JURISDICTION_PSC", "STATE_OWNER"]
    high = flag(flags, "HIGH_RISK_JURISDICTION_PSC")
    assert (high["severity"], high["points"]) == ("high", 30)
    case = high["evidence"][0]["value"]
    assert (case["owner_kind"], case["jurisdiction"], case["legal_form"]) == (
        "legal_person", "Iran", "National Government")
    assert "is governed by law in a high-risk or secrecy jurisdiction (Iran)" in high["reason"]
    state = flag(flags, "STATE_OWNER")
    assert (state["severity"], state["points"]) == ("info", 0)
    leaf = root["children"][0]
    assert (leaf["end"], leaf["state_owner"], leaf["detail"]) == ("legal_person", True, "Iran")


def test_legal_person_governed_by_non_uk_law_is_non_uk():
    _, flags = build({num(1): [legal_person(legal_authority="Laws of France")]})
    assert codes(flags) == ["NON_UK_PSC"]
    assert flags[0]["evidence"][0]["value"]["jurisdiction"] == "France"
    assert "is governed by law outside the UK (France)" in flags[0]["reason"]


def test_legal_person_under_uk_law_raises_nothing():
    _, flags = build({num(1): [legal_person(legal_authority="Charities Act 2011, England And Wales")]})
    assert flags == []


def test_legal_person_falls_back_to_its_address_country():
    _, flags = build({num(1): [legal_person(legal_authority="Founding charter", country="Cayman Islands")]})
    assert codes(flags) == ["HIGH_RISK_JURISDICTION_PSC"]
    value = flags[0]["evidence"][0]["value"]
    assert value["address_country"] == "Cayman Islands"
    assert value["country_source"] == "country taken from the owner's address"
    assert ("is based in a high-risk or secrecy jurisdiction "
            "(Cayman Islands; country taken from the owner's address)") in flags[0]["reason"]


def test_legal_person_address_fallback_outside_uk_says_where_country_came_from():
    _, flags = build({num(1): [legal_person(legal_authority="Founding charter", country="France")]})
    assert codes(flags) == ["NON_UK_PSC"]
    assert "(France; country taken from the owner's address)" in flags[0]["reason"]


def test_legal_person_country_from_its_law_does_not_mention_the_address():
    _, flags = build({num(1): [IRAN_GOVERNMENT]})
    high = flag(flags, "HIGH_RISK_JURISDICTION_PSC")
    assert "country_source" not in high["evidence"][0]["value"]
    assert "address" not in high["reason"]


def test_legal_person_without_a_usable_country_is_unclear_and_name_is_not_used():
    # The name mentions Panama, but the name alone must never decide the country
    _, flags = build({num(1): [legal_person(name="Panama Canal Friends Society",
                                            legal_authority="Its own constitution")]})
    assert codes(flags) == ["JURISDICTION_UNCLEAR"]
    assert (flags[0]["severity"], flags[0]["points"]) == ("low", 5)


def test_legal_person_deeper_in_the_chain_is_checked():
    _, flags = build({num(1): [corporate(2)], num(2): [IRAN_GOVERNMENT]})
    high = flag(flags, "HIGH_RISK_JURISDICTION_PSC")
    assert high["evidence"][0]["value"]["company_number"] == num(2)


def test_state_owner_words():
    assert is_state_owner("Government Of The Islamic Republic Of Iran", "National Government", True)
    assert is_state_owner("The Secretary Of State For Business And Trade", None, True)
    assert is_state_owner("State Of Qatar", "Sovereign state", True)
    assert not is_state_owner("Republic Of Fun Ltd", "Limited company", False)
    assert not is_state_owner("State Street Nominees Limited", "Limited company", False)
    assert not is_state_owner("Example Pension Trustees", "Trust", True)


def test_psc_summary_marks_state_owner():
    assert psc_summary(IRAN_GOVERNMENT)["state_owner"] is True
    assert kind_is_state_owner(person()) is False


# ---------- 1b. Individual owners ----------

def test_owner_living_in_russia_is_low_5_and_uses_residence():
    root, flags = build({num(1): [person(country_of_residence="Russia", nationality="Russian")]})
    assert codes(flags) == ["OWNER_LIVES_OVERSEAS"]
    assert (flags[0]["severity"], flags[0]["points"]) == ("low", 5)
    case = flags[0]["evidence"][0]["value"]
    assert (case["owner_kind"], case["country_of_residence"], case["jurisdiction"]) == ("person", "Russia", "Russia")
    assert root["children"][0]["detail"] == "lives in Russia"


def test_owner_living_in_a_high_risk_country_is_high_30():
    _, flags = build({num(1): [person(country_of_residence="Iran")]})
    assert codes(flags) == ["HIGH_RISK_JURISDICTION_PSC"]
    assert (flags[0]["severity"], flags[0]["points"]) == ("high", 30)
    assert "lives in a high-risk or secrecy jurisdiction (Iran)" in flags[0]["reason"]


@pytest.mark.parametrize("extra", [
    {"country_of_residence": "England"},
    {"country_of_residence": "United Kingdom"},
    {},
    {"country_of_residence": ""},
    {"country_of_residence": "Somewhere"},
    # Nationality is never used
    {"country_of_residence": "Wales", "nationality": "Iranian"},
    {"nationality": "Russian"},
])
def test_owner_in_the_uk_or_unknown_raises_nothing(extra):
    _, flags = build({num(1): [person(**extra)]})
    assert flags == []


def test_owner_living_abroad_deeper_in_the_chain():
    _, flags = build({num(1): [corporate(2)], num(2): [person(country_of_residence="Spain")]})
    assert codes(flags) == ["OWNER_LIVES_OVERSEAS"]
    assert flags[0]["evidence"][0]["value"]["company_number"] == num(2)


def test_residence_helper_prefers_a_high_risk_country():
    assert residence("Spain / Iran") == "Iran"
    assert residence("England") is None


def test_explanation_covers_people_and_companies():
    _, flags = build({num(1): [person(country_of_residence="Iran"),
                               corporate(9, country_registered="Belize", place_registered="Belize")]})
    high = flag(flags, "HIGH_RISK_JURISDICTION_PSC")
    assert risk.clause(high) == "an owner is registered in Belize and an owner lives in Iran"
    _, flags = build({num(1): [person(country_of_residence="Russia")]})
    assert risk.clause(flags[0]) == "an owner lives in Russia"
    _, flags = build({num(1): [IRAN_GOVERNMENT]})
    assert risk.clause(flag(flags, "HIGH_RISK_JURISDICTION_PSC")) == "an owner is governed by law in Iran"


def test_a_person_abroad_does_not_hide_overseas_directors():
    """ALL_DIRECTORS_OVERSEAS is dropped only for company or legal-person owners abroad."""
    from tests.test_service import ACTIVE_COMPANY, FakeClient
    from kyb.service import build_report
    owner = {**person(country_of_residence="Russia"), "notified_on": "2020-01-01"}
    director = {"name": "D", "officer_role": "director", "country_of_residence": "Russia"}
    report = build_report("1", client=FakeClient(ACTIVE_COMPANY, officers=[director], pscs=[owner]))
    assert {"OWNER_LIVES_OVERSEAS", "ALL_DIRECTORS_OVERSEAS"} <= set(codes(report["red_flags"]))
    assert "OWNER_LIVES_OVERSEAS" not in FOREIGN_OWNER_FLAGS


# ---------- 2. Timeline duplicates ----------

def _event(when="2025-03-19", kind="director_left", description="Director left: A Person", link="L1"):
    return {"date": when, "kind": kind, "group": "officers", "description": description, "link": link}


def test_identical_events_are_merged_and_counted():
    merged = merge_duplicates([_event(link="L1"), _event(link="L2"), _event(description="Director left: B", link="L3")])
    assert len(merged) == 2
    assert (merged[0]["filings"], merged[0]["links"]) == (2, ["L1", "L2"])
    assert "filings" not in merged[1]


def test_different_dates_or_kinds_are_not_merged():
    assert len(merge_duplicates([_event(), _event(when="2025-03-20"), _event(kind="secretary_left")])) == 3


class FilingClient:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def __init__(self, items):
        self.items = items

    def get_filing_history_page(self, number, categories, start, per_page=100):
        return {"items": self.items if start == 0 else [], "total_count": len(self.items)}


def _filing(tx, name="A Person", when="2025-03-19"):
    return {"type": "TM01", "date": when, "category": "officers", "transaction_id": tx,
            "description_values": {"officer_name": name, "termination_date": when}}


def test_timeline_shows_a_duplicate_filing_once_and_rapid_changes_counts_it_once():
    limits = {"lookback_months": 24, "page_size": 100, "max_pages": 5, "window_days": 90,
              "min_events": 3, "min_kinds": 1, "ignore_first_days": 0, "points": 15}
    items = [_filing("T1"), _filing("T2"), _filing("T3", name="B Person")]
    timeline = build_timeline(FilingClient(items), {"company_number": "04152338"}, date(2026, 1, 1), limits)
    assert len(timeline["events"]) == 2
    duplicate = next(e for e in timeline["events"] if e.get("filings"))
    assert duplicate["filings"] == 2 and len(duplicate["links"]) == 2
    # Two different changes only: below the minimum of 3, so no flag
    assert rules.rapid_changes(timeline["events"], None, limits) is None
    limits["min_events"] = 2
    changes = rules.rapid_changes(timeline["events"], None, limits)
    assert len(changes["evidence"]) == 2
    assert [e["value"].get("filings") for e in changes["evidence"]].count(2) == 1


# ---------- 3. Overdue filings during insolvency ----------

LATE = {"accounts": {"next_accounts": {"overdue": True}}, "confirmation_statement": {"overdue": True}}


@pytest.mark.parametrize("status", ["liquidation", "administration", "receivership"])
def test_overdue_filings_in_insolvency_are_a_note(status):
    found = rules.overdue_filings({**LATE, "company_status": status}, TODAY)
    assert (found["severity"], found["points"]) == ("info", 0)
    assert "accounts are not usually filed during insolvency" in found["reason"]
    assert {"field": "company_status", "value": status} in found["evidence"]


@pytest.mark.parametrize("status", ["active", "dissolved", "voluntary-arrangement"])
def test_overdue_filings_otherwise_count(status):
    found = rules.overdue_filings({**LATE, "company_status": status}, TODAY)
    assert (found["severity"], found["points"]) == ("medium", 15)


def test_info_overdue_filings_is_left_out_of_the_explanation():
    found = rules.overdue_filings({**LATE, "company_status": "liquidation"}, TODAY)
    assert risk.top_flags([found]) == []


# ---------- 4. NO_PSC for a plc ----------

def test_plc_without_psc_keeps_points_and_explains_the_listed_exemption():
    _, flags = build({num(1): []}, companies={num(1): {"type": "plc"}})
    found = flag(flags, "NO_PSC_UNEXPLAINED")
    assert (found["severity"], found["points"]) == ("high", 25)
    assert "regulated market" in found["evidence"][0]["value"]["note"]
    assert "is or was listed" in found["evidence"][0]["value"]["note"]


def test_private_company_without_psc_has_no_listed_note():
    _, flags = build({num(1): []}, companies={num(1): {"type": "ltd"}})
    assert "note" not in flag(flags, "NO_PSC_UNEXPLAINED")["evidence"][0]["value"]


# ---------- 5. Sanctions: the list gives the company's number ----------

CASE = {"who": "the company", "subject_name": "PHOTON PRO LLP", "list_name": "Photon Pro LLP",
        "list_entry_id": "RUS1116", "regime": "The Russia (Sanctions) (EU Exit) Regulations 2019",
        "designated_on": "31/03/2022", "similarity": 100, "dob_comparison": "not_applicable",
        "matched_on": "company_number"}


def test_company_number_wording():
    found = rules.sanctions_flag("match", CASE)
    assert found["reason"].startswith("The UK Sanctions List gives this company's number (entry RUS1116")
    assert found["reason"].endswith("a person must confirm")
    assert "strong possible match" not in found["reason"].lower()
    assert (found["severity"], found["points"]) == ("hard_stop", 0)
    assert risk.clause(found) == ("the UK Sanctions List gives its company number (entry RUS1116), "
                                  "which a person must confirm")


def test_company_number_of_an_owner_wording():
    found = rules.sanctions_flag("match", {**CASE, "who": "a company in the ownership chain"})
    assert "gives the company number of a company in the ownership chain (PHOTON PRO LLP)" in found["reason"]


def test_name_match_wording_is_unchanged():
    found = rules.sanctions_flag("match", {**CASE, "matched_on": "name"})
    assert found["reason"].startswith("Strong possible match on the UK Sanctions List")


def test_never_says_sanctioned():
    for case in (CASE, {**CASE, "matched_on": "name"}):
        text = rules.sanctions_flag("match", case)["reason"].lower()
        assert "is sanctioned" not in text and "fraudulent" not in text


# ---------- 8. LLP members ----------

def test_llp_members_are_called_members():
    members = [{"name": "A", "officer_role": "llp-designated-member", "country_of_residence": "Russia"},
               {"name": "B", "officer_role": "llp-member", "country_of_residence": "Russia"}]
    found = rules.all_directors_overseas(members)
    assert found["reason"] == "All active members (2) live outside the UK"
    assert risk.clause(found) == "all its members live outside the UK"


def test_tree_walk_still_works_with_new_fields():
    root, _ = build({num(1): [IRAN_GOVERNMENT, person(country_of_residence="Russia")]})
    assert len(list(walk(root))) == 3



# ---------- Sanctions summary counts list entries ----------

def test_sanctions_summary_counts_list_entries_not_individual_matches(tmp_path):
    from tests.test_sanctions import entity, run, write_list
    write_list(tmp_path)
    # The number matches RUS0004, and a previous name matches the same entry by name
    result = run([entity("A Different Name Limited", "01234567"),
                  entity("Northwind Trading Limited", role="a previous name of the company")], tmp_path)
    assert {m["list_entry_id"] for m in result["matches"]} == {"RUS0004"}
    assert len(result["matches"]) == 2
    assert result["summary"].startswith("1 possible match among 2 names")
