"""KYB business logic: builds a report and red flags from API data."""
from datetime import date, datetime, timezone

from kyb import sic
from kyb.cache import ResponseCache
from kyb.client import CompaniesHouseClient, api_settings
from kyb.config import load_settings
from kyb.jurisdictions import list_version
from kyb.officers import OfficerChecks
from kyb.filings import build_timeline
from kyb.ownership import (
    OwnershipTree, active_exemptions, company_numbers, is_active, ownership_summary, walk,
)
from kyb.profile import build_company_summary, section
from kyb.risk import assess
from kyb.profile import parse_date
from kyb.rules import find_red_flags, idv_status, rapid_changes
from kyb.thresholds import load_thresholds


FOREIGN_OWNER_FLAGS = ("NON_UK_PSC", "HIGH_RISK_JURISDICTION_PSC")


def create_client(use_cache: bool = True) -> CompaniesHouseClient:
    """A new client for one check. The file cache is used unless `use_cache` is False."""
    settings, api = load_settings(), api_settings()
    cache = ResponseCache(ttl_seconds=api["cache_ttl_seconds"],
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
    return _person(officer, "officer_role", "appointed_on", "resigned_on")


def psc_summary(psc: dict) -> dict:
    identification = section(psc, "identification")
    return {
        **_person(psc, "kind", "notified_on", "ceased_on"),
        "kind": psc.get("kind"),
        "natures_of_control": psc.get("natures_of_control") or [],
        "identification": {
            key: identification.get(key)
            for key in ("legal_form", "legal_authority", "country_registered",
                        "place_registered", "registration_number")
        } if identification else None,
    }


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


def limitations() -> list[str]:
    jurisdictions, activities = list_version(), sic.list_version()
    return [
        "Companies House does not verify all the data that companies file.",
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
    foreign_owner = any(f["code"] in FOREIGN_OWNER_FLAGS for f in tree.flags)
    checks = OfficerChecks(client, company, active_officers, company_numbers(tree.root), today,
                           foreign_owner=foreign_owner)

    summary = build_company_summary(company, company_number, today)
    limits = load_thresholds()["rapid_changes"]
    timeline = build_timeline(client, {**company, "company_number": summary["company_number"]},
                              today, limits)
    # Listed: the company itself is exempt as listed, or its ownership ends at one that is
    listed_group = any(node["end"] == "exemption" for node in walk(tree.root))
    changes = rapid_changes(timeline["events"], parse_date(company.get("date_of_creation")),
                            limits, listed_group)
    red_flags = (find_red_flags(company, today) + tree.flags + checks.flags
                 + ([changes] if changes else []))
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
        "active_officers": officer_records,
        "officer_check_notes": checks.notes,
        "total_officers": len(raw["officers"]),
        "active_pscs": [psc_summary(p) for p in active_pscs],
        "psc_statements": [statement_summary(s) for s in active_statements],
        "exemptions": exemptions,
        "timeline": timeline,
        "ownership": tree.root,
        "ownership_summary": ownership_summary(tree.root),
        "red_flags": red_flags,
        "jurisdiction_list": list_version(),
        "sic_list": sic.list_version(),
        "limitations": limitations(),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "api_calls": getattr(client, "call_count", None),
        "data_source": client.data_source() if hasattr(client, "data_source") else None,
    }
