"""Writes web/tests/fixtures/all_flags.json: one example of every flag the engine can
raise, built with the real rule functions and made-up names. The website tests use it to
check that every kind of flag and evidence renders. Also writes business_cases.json: the
"What this company does" result for each kind of profile, from kyb/business.py.
tests/test_web_fixtures.py fails if either file is out of date: run
`.venv/bin/python scripts/make_web_fixtures.py` to refresh them.
"""
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kyb import rules  # noqa: E402
from kyb.business import describe_business  # noqa: E402
from kyb.thresholds import load_thresholds  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "web" / "tests" / "fixtures" / "all_flags.json"
BUSINESS_OUT = OUT.parent / "business_cases.json"
TODAY = date(2026, 11, 27)


def idv_flag(person: dict, co: dict) -> dict:
    """IDV_INCOMPLETE for a director and an owner (PSC), merged into one flag."""
    owner = {"name": "Mr Omar Example", "kind": "individual-person-with-significant-control",
             "identity_verification_details": {"appointment_verification_statement_due_on": "2026-02-01"}}
    flags: list[dict] = []
    rules.add_flag(flags, rules.idv_incomplete(person, TODAY))
    rules.add_flag(flags, rules.owner_idv_incomplete(co, owner, TODAY))
    return flags[0]


def build() -> list[dict]:
    limits = load_thresholds()
    co = {"company_number": "00000001", "company_name": "EXAMPLE TRADING LTD", "depth": 0}
    parent = {"company_number": "00000002", "company_name": "EXAMPLE PARENT LTD", "depth": 1,
              "status": "dissolved"}
    owner = {"company_name": "Offshore Example Ltd", "company_number": "00000009", "detail": "Belize"}
    ident = {"country_registered": "Belize", "place_registered": "Belize", "legal_authority": "IBC Act",
             "registration_number": "123456"}
    person = {"name": "SMITH, Jane Anne, Mrs", "officer_role": "director", "country_of_residence": "Spain",
              "identity_verification_details": {"appointment_verification_statement_due_on": "2026-01-15"}}
    corporate = {"name": "EXAMPLE NOMINEES LIMITED", "officer_role": "corporate-secretary",
                 "identification": {"registration_number": "00000003"}}
    counts = {"total": 52, "current": 21, "active": 6, "dissolved": 45, "other": 1, "new_last_12_months": 6,
              "short_appointments": 32, "resigned": 30}
    summary = {"outside_group": counts, "capped": False}
    events = [{"date": d, "kind": k, "group": g, "description": t,
               "link": "https://find-and-update.company-information.service.gov.uk/company/00000001/filing-history/T1/document?format=pdf&download=0"}
              for d, k, g, t in (("2026-06-01", "director_appointed", "officers", "Director appointed: Jane Anne Smith"),
                                 ("2026-06-10", "address_changed", "address", "Registered office moved: 1 High Street"),
                                 ("2026-07-01", "owner_added", "owners", "Owner added (company): Offshore Example Ltd"))]
    sanction_case = {"who": "a director", "subject_name": "Jane Anne Smith", "list_name": "Jane SMITH",
                     "list_entry_id": "RUS0001", "regime": "The Russia (Sanctions) (EU Exit) Regulations 2019",
                     "designated_on": "01/03/2022", "similarity": 91, "dob_comparison": "not_available",
                     "matched_on": "name"}
    disqualified = {"name": "SMITH, Jane Anne, Mrs", "display_name": "Jane Anne SMITH", "role": "a director",
                    "date_of_birth": {"year": 1970, "month": 5}, "register_name": "Jane Anne SMITH",
                    "officer_id": "abc123", "match_basis": rules.MATCH_BASIS,
                    "url": rules.DISQUALIFIED_URL.format("abc123")}
    period = {"from": "2020-03-01", "reason": "Company Directors Disqualification Act 1986, section 6 "
              "(unfit conduct as a director of an insolvent company), by undertaking",
              "company_names": ["FAILED TRADING LTD"]}
    profile = {"company_status": "dissolved", "date_of_creation": "2026-08-01",
               "accounts": {"overdue": True}, "confirmation_statement": {"overdue": True},
               "registered_office_is_in_dispute": True,
               "registered_office_address": {"address_line_1": "Companies House Default Address"},
               "previous_company_names": [{"name": "OLD NAME LTD", "ceased_on": "2026-10-01"}],
               "has_insolvency_history": True, "links": {"insolvency": "/company/00000001/insolvency"},
               "sic_codes": ["92000", "64110", "56103"]}
    flags = rules.find_red_flags(profile, TODAY)
    flags += [rules.status_unknown({}, TODAY)]
    flags += [
        rules.no_psc_unexplained(co, "plc"), rules.non_uk_psc(co, {**owner, "detail": "France"}, ident, "France"),
        rules.owner_lives_overseas(co, {"company_name": "Jane Anne Smith"}, "Russia", "Russia"),
        rules.state_owner(co, {"company_name": "Government Of Example"}, "National Government"),
        rules.high_risk_jurisdiction_psc(co, owner, ident, "Belize"), rules.uk_psc_no_number(co, owner, ident),
        rules.jurisdiction_unclear(co, owner, ident),
        rules.psc_name_mismatch(co, {"company_name": "Filed Name Ltd", "company_number": "00000005"}, "OTHER LTD"),
        rules.psc_name_near_match(co, {"company_name": "Example Parents Ltd", "company_number": "00000002"},
                                  "EXAMPLE PARENT LTD", 93),
        rules.owner_not_found(co, {"company_name": "Ghost Ltd", "company_number": "00000006"}),
        rules.parent_not_active(parent),
        rules.circular_ownership(co, {"company_name": "EXAMPLE TRADING LTD", "company_number": "00000001"}),
        rules.ownership_depth_limit({**co, "depth": 5}),
        rules.nominee_director_pattern(person, summary, limits["nominee_pattern"]),
        rules.many_directorships(person, summary, limits["min_current_companies"]),
        rules.many_new_appointments(person, summary, limits["min_new_companies"]),
        rules.corporate_director(corporate),
        idv_flag(person, co),
        rules.director_lives_high_risk({**person, "name": "KARIMI, Reza", "country_of_residence": "Iran"}),
        rules.all_directors_overseas([person]),
        rules.rapid_changes(events, date(2010, 1, 1), limits["rapid_changes"]),
        rules.sanctions_flag("match", {**sanction_case, "dob_comparison": "match"}),
        rules.sanctions_flag("possible", sanction_case),
        rules.director_disqualified({**disqualified, "disqualifications": [
            {**period, "until": "2030-03-01", "current": True}]}, limits["disqualifications"]["current_points"]),
        rules.director_previously_disqualified({**disqualified, "disqualifications": [
            {**period, "until": "2024-03-01", "current": False}]}, limits["disqualifications"]["ended_points"]),
    ]
    return [f for f in flags if f]


def build_business() -> dict[str, dict]:
    """One "What this company does" result per case, with made-up profiles."""
    base = {"type": "ltd", "date_of_creation": "2019-03-04", "company_status": "active",
            "registered_office_address": {"locality": "LONDON"}}
    cases = {
        "normal": {"sic_codes": ["47110"], "type": "plc", "date_of_creation": "1947-11-27",
                   "registered_office_address": {"locality": "WELWYN GARDEN CITY"}},
        "vague": {"sic_codes": ["82990"]},
        "dormant": {"sic_codes": ["99999"]},
        "no_sic": {"sic_codes": []},
        "four_codes": {"sic_codes": ["41202", "43999", "68100", "41201", "43210"]},
        "sic_2003": {"sic_codes": ["7487"]},
        "unknown": {"sic_codes": ["12345"]},
        "previous_name": {"sic_codes": ["56101"], "previous_company_names": [
            {"name": "NGX TRADING LTD", "effective_from": "2019-03-04", "ceased_on": "2025-09-02"}]},
        "dissolved": {"sic_codes": ["47910"], "company_status": "dissolved"},
    }
    return {name: describe_business({**base, **profile}, TODAY) for name, profile in cases.items()}


if __name__ == "__main__":
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    BUSINESS_OUT.write_text(json.dumps(build_business(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} and {BUSINESS_OUT}")
