"""KYB business logic: builds a report and red flags from API data."""
import json
import re
from datetime import date, datetime, timezone

from kyb import rules, sanctions, sic
from kyb.business import describe_business
from kyb.cache import ResponseCache
from kyb.client import CompaniesHouseClient, api_settings
from kyb.config import load_settings
from kyb.disqualifications import DisqualificationChecks
from kyb.filings import build_timeline, dissolution_details
from kyb.jurisdictions import classify, is_state_owner, list_version
from kyb.officers import OfficerChecks
from kyb.ownership import (
    OwnershipTree, active_exemptions, company_numbers, is_active, ownership_summary, walk,
)
from kyb.profile import build_company_summary, parse_date, section
from kyb.risk import assess
from kyb.rules import find_red_flags, idv_status, rapid_changes
from kyb.retention import load_retention
from kyb.thresholds import load_thresholds


FOREIGN_OWNER_FLAGS = ("NON_UK_PSC", "HIGH_RISK_JURISDICTION_PSC")


def create_client(use_cache: bool = True) -> CompaniesHouseClient:
    """A new client for one check. The file cache is used unless `use_cache` is False."""
    settings, api = load_settings(), api_settings()
    # The privacy policy promises this limit: it comes from data/retention.json
    cache = ResponseCache(ttl_seconds=load_retention()["cache_hours"] * 3600,
                          not_found_ttl_seconds=api["not_found_cache_ttl_seconds"]) if use_cache else None
    return CompaniesHouseClient(settings.api_key, settings.base_url, settings.timeout, cache=cache)


def _person(record: dict, role: str, appointed: str, resigned: str) -> dict:
    """Keep only the fields the report needs. Anything not listed here is left out."""
    born = section(record, "date_of_birth")
    return {
        "name": record.get("name"),
        "role": record.get(role),
        "appointed_on": record.get(appointed),
        "resigned_on": record.get(resigned),
        "date_of_birth": {"month": born.get("month"), "year": born.get("year")} if born else None,
        "nationality": record.get("nationality"),
        "country_of_residence": record.get("country_of_residence"),
    }


def officer_summary(officer: dict) -> dict:
    # The officer ID is Companies House's public identifier, from the appointments link.
    # The same person can have several IDs, so the website groups by name and birth date too.
    link = section(section(officer, "links"), "officer").get("appointments") or ""
    match = re.fullmatch(r"/officers/([\w-]+)/appointments", link)
    return {**_person(officer, "officer_role", "appointed_on", "resigned_on"),
            "officer_id": match[1] if match else None}


def psc_summary(psc: dict) -> dict:
    identification = section(psc, "identification")
    return {
        **_person(psc, "kind", "notified_on", "ceased_on"),
        "kind": psc.get("kind"),
        "natures_of_control": psc.get("natures_of_control") or [],
        "state_owner": kind_is_state_owner(psc),
        "identification": {
            key: identification.get(key)
            for key in ("legal_form", "legal_authority", "country_registered",
                        "place_registered", "registration_number")
        } if identification else None,
    }


def kind_is_state_owner(psc: dict) -> bool:
    kind = psc.get("kind") or ""
    if not kind.startswith(("legal-person-", "corporate-entity-")):
        return False
    return is_state_owner(psc.get("name"), section(psc, "identification").get("legal_form"),
                          legal_person=kind.startswith("legal-person-"))


def statement_summary(statement: dict) -> dict:
    return {key: statement.get(key) for key in ("statement", "notified_on", "ceased_on")}


def fetch_raw(company_number: str, client=None) -> dict | None:
    """Return the API data as received, or None if the company is not found.

    It contains personal data (including addresses): do not store it.
    """
    client = client or create_client()
    company = client.get_company(company_number)
    if not company:
        return None
    return {
        "company": company,
        "officers": client.get_officers(company_number),
        "pscs": client.get_pscs(company_number),
        "psc_statements": client.get_psc_statements(company_number),
        "exemptions": client.get_exemptions(company_number),
    }


def _sanctions_limitations(screening: dict | None) -> list[str]:
    if screening is None:
        return []
    if not screening["checked"]:
        return ["Sanctions were not checked: there is no local copy of the UK Sanctions List."]
    notes = ["Sanctions screening compares names, dates of birth and UK company numbers only; "
             "a person must confirm any match."]
    if screening["stale"]:
        notes.insert(0, f"The local UK Sanctions List was published on "
                        f"{screening['list_published_on']}, {screening['list_age_days']} days ago; "
                        "run `python3 main.py sanctions update`.")
    return notes


def _dob(record: dict) -> dict | None:
    born = section(record, "date_of_birth")
    return {"year": born.get("year"), "month": born.get("month")} if born.get("year") else None


def sanctions_subjects(company: dict, summary: dict, officers: list[dict], pscs: list[dict],
                       root: dict) -> list[dict]:
    """Every name to screen: the company, its previous names, active officers, active
    owners, and the companies and owners in its ownership chain."""
    subjects = [{"role": "the company", "name": summary["company_name"], "kind": "entity",
                 "company_number": summary["company_number"]}]
    subjects += [{"role": "a previous name of the company", "name": n["name"], "kind": "entity"}
                 for n in summary["previous_company_names"] if n.get("name")]
    for o in officers:
        role = "a director" if rules.is_director(o) else "an officer"
        if rules.is_corporate(o):
            subjects.append({"role": role, "name": o.get("name"), "kind": "entity",
                             "company_number": section(o, "identification").get("registration_number")})
        else:
            subjects.append({"role": role, "name": sanctions.companies_house_name(o.get("name")),
                             "kind": "person", "dob": _dob(o)})
    for p in pscs:
        kind = p.get("kind") or ""
        if kind.startswith("super-secure"):
            continue
        if kind.startswith("individual"):
            subjects.append({"role": "an owner", "name": p.get("name"), "kind": "person", "dob": _dob(p)})
        else:
            identification = section(p, "identification")
            uk = classify(identification)[0] == "uk"
            subjects.append({"role": "an owner", "name": p.get("name"), "kind": "entity",
                             "company_number": identification.get("registration_number") if uk else None})
    for node in walk(root):
        if node["depth"] == 0 or node["end"] == "protected":
            continue
        if node["end"] == "person":
            if node["depth"] > 1:  # direct owners are screened above, with their date of birth
                subjects.append({"role": "an owner in the ownership chain", "name": node["company_name"],
                                 "kind": "person"})
        elif node["depth"] > 1 or node["company_number"]:
            subjects.append({"role": "a company in the ownership chain", "name": node["company_name"],
                             "kind": "entity", "company_number": node["company_number"]})
    unique, seen = [], set()
    for s in subjects:
        key = (s["kind"], sanctions.normalise_name(s["name"], s["kind"] == "person"),
               s.get("company_number"), json.dumps(s.get("dob"), sort_keys=True))
        if s["name"] and key not in seen:
            seen.add(key)
            unique.append(s)
    return unique


def limitations(screening: dict | None = None) -> list[str]:
    jurisdictions, activities = list_version(), sic.list_version()
    return _sanctions_limitations(screening) + [
        "Companies House does not verify all the data that companies file.",
        "The disqualified directors check matches name and birth month/year only; "
        "a match is possible, not certain.",
        "Changes to an existing owner's details are not counted as ownership changes.",
        "One person can have several officer records, so appointment counts can be too low.",
        "The same-group check is approximate: it uses the ownership tree, or the same first word "
        "of the name and the same registered office postcode.",
        f"Jurisdiction list {jurisdictions['version']} (last reviewed "
        f"{jurisdictions['last_reviewed']}) is a judgement and must be reviewed regularly.",
        f"SIC risk list {activities['version']} (last reviewed {activities['last_reviewed']}) "
        "is a judgement; companies choose their own SIC codes.",
    ]


def build_report(company_number: str, client=None, today: date | None = None) -> dict | None:
    """Run a full KYB check and return a JSON-serialisable report.

    Return None if the company is not found. `client` and `today` can be passed in for tests.
    """
    today = today or date.today()
    client = client or create_client()
    raw = fetch_raw(company_number, client)
    if not raw:
        return None

    company = raw["company"]
    exemptions = active_exemptions(raw["exemptions"])
    active_pscs = [p for p in raw["pscs"] if is_active(p)]
    active_statements = [s for s in raw["psc_statements"] if is_active(s)]
    tree = OwnershipTree(client, company_number)
    active_officers = [o for o in raw["officers"] if not o.get("resigned_on")]
    # Only company and legal-person owners: an individual owner living abroad is flagged on
    # its own (OWNER_LIVES_OVERSEAS) and does not explain overseas directors away
    foreign_owner = any(f["code"] in FOREIGN_OWNER_FLAGS
                        and any(e["value"].get("owner_kind") != "person" for e in f["evidence"])
                        for f in tree.flags)
    checks = OfficerChecks(client, company, active_officers, company_numbers(tree.root), today,
                           foreign_owner=foreign_owner, pscs=active_pscs)
    disqualified = DisqualificationChecks(client, active_officers, active_pscs, today)

    summary = build_company_summary(company, company_number, today)
    summary["dissolution"] = dissolution_details(client, {**company, "company_number": summary["company_number"]})
    limits = load_thresholds()["rapid_changes"]
    timeline = build_timeline(client, {**company, "company_number": summary["company_number"]},
                              today, limits)
    # Listed: the company itself is exempt as listed, or its ownership ends at one that is
    listed_group = any(node["end"] == "exemption" for node in walk(tree.root))
    changes = rapid_changes(timeline["events"], parse_date(company.get("date_of_creation")),
                            limits, listed_group)
    screening = sanctions.screen(
        sanctions_subjects(company, summary, active_officers, active_pscs, tree.root),
        load_thresholds()["sanctions"], today)
    red_flags = (find_red_flags(company, today) + tree.flags + checks.flags
                 + ([changes] if changes else []) + screening.pop("flags") + disqualified.flags)
    officer_records = []
    for officer, appointments in zip(active_officers, checks.summaries):
        verification, due = idv_status(officer, today)
        officer_records.append({
            **officer_summary(officer),
            "identity_verification": verification,
            "identity_verification_due_on": due,
            "appointments": appointments,
        })

    return {
        "risk": assess(red_flags, summary, tree.root, officer_records),
        "company": summary,
        # What the company says it does: information only, never part of the score
        "business": describe_business(company, today),
        "active_officers": officer_records,
        "officer_check_notes": checks.notes,
        "total_officers": len(raw["officers"]),
        "active_pscs": [psc_summary(p) for p in active_pscs],
        "psc_statements": [statement_summary(s) for s in active_statements],
        "exemptions": exemptions,
        "timeline": timeline,
        "sanctions": screening,
        "disqualifications": disqualified.summary,
        "ownership": tree.root,
        "ownership_summary": ownership_summary(tree.root),
        "red_flags": red_flags,
        "jurisdiction_list": list_version(),
        "sic_list": sic.list_version(),
        "limitations": limitations(screening),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "api_calls": getattr(client, "call_count", None),
        "data_source": client.data_source() if hasattr(client, "data_source") else None,
    }
