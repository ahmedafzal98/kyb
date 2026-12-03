"""Red-flag rules. Each rule takes the company profile and today's date, and returns
one flag dict, or None if the rule does not apply. No API calls happen here.

To add a profile rule: write a function and add it to PROFILE_RULES.
"""
import re
from datetime import date

from kyb import sic
from kyb.jurisdictions import UK, find_jurisdictions, is_high_risk, residence
from kyb.profile import accounts_overdue, age_in_months, format_address, format_age, parse_date, section, within_months
from kyb.thresholds import load_thresholds


OK_STATUSES = ("active", "open", "registered")
DEFAULT_ADDRESS = "COMPANIES HOUSE DEFAULT ADDRESS"
# Statuses in which accounts are not usually filed: overdue filings are only a note
FILING_PAUSE_STATUSES = ("liquidation", "administration", "receivership", "insolvency-proceedings")
INSOLVENCY_STATUSES = (
    "liquidation", "administration", "receivership", "insolvency-proceedings",
    "voluntary-arrangement",
)


def make_flag(code: str, severity: str, points: int, reason: str,
              evidence: list[tuple]) -> dict:
    """Build a flag. `evidence` is a list of (field, value) pairs."""
    return {
        "code": code,
        "severity": severity,
        "points": points,
        "reason": reason,
        "evidence": [{"field": field, "value": value} for field, value in evidence],
    }


def add_flag(flags: list[dict], flag: dict) -> None:
    """Keep one flag per code: more cases add to its evidence and reason, not to its points."""
    for existing in flags:
        if existing["code"] == flag["code"]:
            # The same case can be found more than once
            if flag["evidence"][0] not in existing["evidence"]:
                existing["evidence"] += flag["evidence"]
                existing["reason"] += "; " + flag["reason"]
            return
    flags.append(flag)


def not_active(company: dict, today: date) -> dict | None:
    status = company.get("company_status")
    if not status or status in OK_STATUSES:
        return None
    return make_flag(
        "NOT_ACTIVE", "hard_stop", 0, f"Company status is '{status}', not active",
        [("company_status", status)],
    )


def status_unknown(company: dict, today: date) -> dict | None:
    status = company.get("company_status")
    if status:
        return None
    return make_flag(
        "STATUS_UNKNOWN", "info", 0, "Company status is missing", [("company_status", status)]
    )


def young_company(company: dict, today: date) -> dict | None:
    created = parse_date(company.get("date_of_creation"))
    if not created or not within_months(created, today, 12):
        return None
    age = age_in_months(created, today)
    return make_flag(
        "YOUNG_COMPANY", "medium", 15 if age < 6 else 8,
        f"Company is {format_age(age)} old",
        [("date_of_creation", company["date_of_creation"])],
    )


def overdue_filings(company: dict, today: date) -> dict | None:
    accounts_field, accounts_late = accounts_overdue(company)
    statement_late = section(company, "confirmation_statement").get("overdue") is True
    found = []
    if accounts_late:
        found.append((accounts_field, "accounts"))
    if statement_late:
        found.append(("confirmation_statement.overdue", "confirmation statement"))
    if not found:
        return None
    subject = " and ".join(text for _, text in found)
    verb = "is" if subject == "confirmation statement" else "are"
    reason, evidence = f"{subject.capitalize()} {verb} overdue", [(field, True) for field, _ in found]
    status = company.get("company_status")
    if status in FILING_PAUSE_STATUSES:
        # An insolvency practitioner runs the company: late filings are expected, not a warning
        return make_flag("OVERDUE_FILINGS", "info", 0,
                         f"{reason}; accounts are not usually filed during insolvency "
                         f"(the company is in {status.replace('-', ' ')})",
                         evidence + [("company_status", status)])
    return make_flag("OVERDUE_FILINGS", "medium", 15, reason, evidence)


def address_issue(company: dict, today: date) -> dict | None:
    checks = (
        ("registered_office_is_in_dispute", "is in dispute"),
        ("undeliverable_registered_office_address", "cannot receive mail"),
    )
    found = [(field, text) for field, text in checks if company.get(field) is True]
    if not found:
        return None
    reason = "Registered office address " + " and ".join(text for _, text in found)
    evidence = [(field, True) for field, _ in found]
    if DEFAULT_ADDRESS in format_address(section(company, "registered_office_address")).upper():
        reason = "Companies House moved the company to its default address; r" + reason[1:]
        evidence.append(("registered_office_address", DEFAULT_ADDRESS))
    return make_flag("ADDRESS_ISSUE", "medium", 15, reason, evidence)


def recent_name_change(company: dict, today: date) -> dict | None:
    dated = []
    for item in company.get("previous_company_names") or []:
        ceased = parse_date(item.get("ceased_on"))
        if ceased:
            dated.append((ceased, item))
    if not dated:
        return None
    # The order of the list is not guaranteed, so pick the latest date
    ceased, item = max(dated, key=lambda pair: pair[0])
    if not within_months(ceased, today, 12):
        return None
    return make_flag(
        "RECENT_NAME_CHANGE", "low", 8,
        f"Company changed its name on {item['ceased_on']} (previously '{item.get('name')}')",
        [("previous_company_names.ceased_on", item["ceased_on"])],
    )


def insolvency_history(company: dict, today: date) -> dict | None:
    reasons, evidence = [], []
    status = company.get("company_status")
    if status in INSOLVENCY_STATUSES:
        reasons.append(f"has status '{status}'")
        evidence.append(("company_status", status))
    if company.get("has_been_liquidated") is True:
        reasons.append("has been liquidated")
        evidence.append(("has_been_liquidated", True))
    if company.get("has_insolvency_history") is True:
        evidence.append(("has_insolvency_history", True))
    link = section(company, "links").get("insolvency")
    if link:
        evidence.append(("links.insolvency", link))
    if not evidence:
        return None
    if link or company.get("has_insolvency_history") is True:
        reasons.append("has insolvency history")
    return make_flag(
        "INSOLVENCY_HISTORY", "high", 25, "Company " + " and ".join(reasons), evidence
    )


def _sic_evidence(codes: list[str]) -> list[tuple]:
    return [("sic_codes", {"code": c, "description": sic.describe(c)}) for c in codes]


def _sic_text(codes: list[str]) -> str:
    return ", ".join(f"{c} {sic.describe(c)}" for c in codes)


def many_sic_codes(company: dict, today: date) -> dict | None:
    codes = sic.company_codes(company)
    if len(codes) < load_thresholds()["many_sic_codes"]:
        return None
    return make_flag("MANY_SIC_CODES", "info", 0, f"Company lists {len(codes)} SIC codes",
                     _sic_evidence(codes))


def regulated_sic(company: dict, today: date) -> dict | None:
    # A code that is also high-risk counts only there, because that flag is higher
    codes = [c for c in sic.company_codes(company)
             if sic.is_regulated(c) and not sic.is_high_risk(c)]
    if not codes:
        return None
    return make_flag("REGULATED_SIC", "medium", 10,
                     f"Company lists a financial services activity: {_sic_text(codes)}",
                     _sic_evidence(codes))


def high_risk_activity(company: dict, today: date) -> dict | None:
    codes = [c for c in sic.company_codes(company) if sic.is_high_risk(c)]
    if not codes:
        return None
    return make_flag("HIGH_RISK_ACTIVITY", "medium", 15,
                     f"Company lists a higher-risk activity: {_sic_text(codes)}",
                     _sic_evidence(codes))


def cash_intensive_activity(company: dict, today: date) -> dict | None:
    codes = [c for c in sic.company_codes(company) if sic.is_cash_intensive(c)]
    if not codes:
        return None
    return make_flag("CASH_INTENSIVE_ACTIVITY", "low", 5,
                     f"Company lists a cash-intensive activity: {_sic_text(codes)}",
                     _sic_evidence(codes))


PROFILE_RULES = (
    not_active,
    status_unknown,
    young_company,
    overdue_filings,
    address_issue,
    recent_name_change,
    insolvency_history,
    many_sic_codes,
    regulated_sic,
    high_risk_activity,
    cash_intensive_activity,
)


# ---------- Ownership flags ----------
# Raised by the ownership tree. Each piece of evidence is one case: the company in the chain
# where it was found, plus details of the owner.

def _label(node: dict) -> str:
    return f"{node['company_name']} ({node['company_number']})"


def _ownership_flag(code, severity, points, reason, found_at: dict, **details) -> dict:
    case = {key: found_at[key] for key in ("company_number", "company_name", "depth")}
    return make_flag(code, severity, points, reason, [("ownership", {**case, **details})])


# Owner kinds in the evidence: "company" (corporate PSC), "legal_person" (such as a
# government or a trust body) and "person" (an individual)
COMPANY_FIELDS = ("country_registered", "place_registered", "legal_authority", "registration_number")
LEGAL_PERSON_FIELDS = ("legal_form", "legal_authority")


def _owner_flag(code, severity, points, problem, company, owner, identification,
                owner_kind="company", **details) -> dict:
    """A flag about a company or legal-person owner that cannot be followed."""
    fields = LEGAL_PERSON_FIELDS if owner_kind == "legal_person" else COMPANY_FIELDS
    filed = {key: identification.get(key) for key in fields}
    return _ownership_flag(
        code, severity, points,
        f"{owner['company_name']}, an owner of {_label(company)}, {problem}",
        company, owner_name=owner["company_name"], owner_kind=owner_kind, **filed, **details,
    )


def _where(owner_kind: str) -> str:
    return "is governed by law" if owner_kind == "legal_person" else "is registered"


ADDRESS_SOURCE = "country taken from the owner's address"


def _from_address(where: str, details: dict) -> str:
    """When the country came from the owner's address rather than its identification,
    say so in the reason and the evidence."""
    if "address_country" not in details:
        return where
    details["country_source"] = ADDRESS_SOURCE
    return f"{where}; {ADDRESS_SOURCE}"


def _where_text(owner_kind: str, details: dict) -> str:
    if owner_kind == "legal_person" and "address_country" in details:
        return "is based"
    return _where(owner_kind)


def non_uk_psc(company: dict, owner: dict, identification: dict, place: str,
               owner_kind: str = "company", **details) -> dict:
    where = owner["detail"] if owner_kind == "company" else place
    verb = _where_text(owner_kind, details)
    where = _from_address(where, details)
    return _owner_flag("NON_UK_PSC", "medium", 15, f"{verb} outside the UK ({where})",
                       company, owner, identification, owner_kind, jurisdiction=place, **details)


def high_risk_jurisdiction_psc(company: dict, owner: dict, identification: dict, place: str,
                               owner_kind: str = "company", **details) -> dict:
    verb = _where_text(owner_kind, details)
    where = _from_address(place, details)
    return _owner_flag("HIGH_RISK_JURISDICTION_PSC", "high", 30,
                       f"{verb} in a high-risk or secrecy jurisdiction ({where})",
                       company, owner, identification, owner_kind, jurisdiction=place, **details)


def uk_psc_no_number(company: dict, owner: dict, identification: dict) -> dict:
    return _owner_flag("UK_PSC_NO_NUMBER", "medium", 10,
                       "looks UK-registered but has no usable company number",
                       company, owner, identification)


def jurisdiction_unclear(company: dict, owner: dict, identification: dict,
                         owner_kind: str = "company", **details) -> dict:
    problem = ("does not say under which country's law it is governed"
               if owner_kind == "legal_person" else "has an unclear place of registration")
    return _owner_flag("JURISDICTION_UNCLEAR", "low", 5, problem,
                       company, owner, identification, owner_kind, **details)


def _person_case(company: dict, owner: dict, country: str, place: str) -> dict:
    return {"owner_name": owner["company_name"], "owner_kind": "person",
            "country_of_residence": country, "jurisdiction": place}


def owner_lives_overseas(company: dict, owner: dict, country: str, place: str) -> dict:
    """An individual owner whose country of residence (not nationality) is outside the UK."""
    return _ownership_flag(
        "OWNER_LIVES_OVERSEAS", "low", 5,
        f"{owner['company_name']}, an owner of {_label(company)}, lives outside the UK ({place})",
        company, **_person_case(company, owner, country, place))


def owner_lives_high_risk(company: dict, owner: dict, country: str, place: str) -> dict:
    return _ownership_flag(
        "HIGH_RISK_JURISDICTION_PSC", "high", 30,
        f"{owner['company_name']}, an owner of {_label(company)}, lives in a high-risk or "
        f"secrecy jurisdiction ({place})",
        company, **_person_case(company, owner, country, place))


def state_owner(company: dict, owner: dict, legal_form: str | None) -> dict:
    return _ownership_flag(
        "STATE_OWNER", "info", 0,
        f"{owner['company_name']}, an owner of {_label(company)}, is a state or government body",
        company, owner_name=owner["company_name"], legal_form=legal_form)


def psc_name_mismatch(company: dict, owner: dict, actual_name: str) -> dict:
    return _ownership_flag(
        "PSC_NAME_MISMATCH", "medium", 10,
        f"{_label(company)} lists {_label(owner)} as an owner, "
        f"but that number belongs to {actual_name}",
        company, owner_name=owner["company_name"],
        registration_number=owner["company_number"], registered_name=actual_name,
    )


def psc_name_near_match(company: dict, owner: dict, actual_name: str, score: int) -> dict:
    return _ownership_flag(
        "PSC_NAME_NEAR_MATCH", "info", 0,
        f"{_label(company)} lists {_label(owner)} as an owner; "
        f"the number belongs to the similarly named {actual_name}",
        company, owner_name=owner["company_name"],
        registration_number=owner["company_number"], registered_name=actual_name,
        similarity=score,
    )


def owner_not_found(company: dict, owner: dict) -> dict:
    return _ownership_flag(
        "OWNER_NOT_FOUND", "medium", 10,
        f"{_label(company)} lists {_label(owner)} as an owner, but that number was not found",
        company, owner_name=owner["company_name"], registration_number=owner["company_number"],
    )


def parent_not_active(node: dict) -> dict:
    return _ownership_flag(
        "PARENT_NOT_ACTIVE", "medium", 15,
        f"{_label(node)}, a company in the ownership chain, has status '{node['status']}'",
        node, company_status=node["status"],
    )


def circular_ownership(company: dict, owner: dict) -> dict:
    return _ownership_flag(
        "CIRCULAR_OWNERSHIP", "high", 25,
        f"{_label(company)} lists {_label(owner)} as an owner, "
        "which already appears in its own ownership chain",
        company, owner_name=owner["company_name"], registration_number=owner["company_number"],
    )


def circular_ownership_with_owner_found(flag: dict) -> dict:
    """A loop matters less when another branch still reaches a real owner."""
    return {
        **flag, "severity": "low", "points": 5,
        "reason": flag["reason"] + "; the loop exists, but a real owner was still found "
                                   "in another branch",
    }


def ownership_depth_limit(node: dict) -> dict:
    return _ownership_flag(
        "OWNERSHIP_DEPTH_LIMIT", "info", 0,
        f"Ownership was not followed beyond {_label(node)}", node,
    )


LISTED_EXEMPTION_NOTE = ("Companies traded on a regulated market (such as the Main Market of the "
                         "London Stock Exchange) are exempt from the PSC rules; check whether this "
                         "company is or was listed")


def no_psc_unexplained(node: dict, company_type: str | None = None) -> dict:
    details = {"note": LISTED_EXEMPTION_NOTE} if company_type == "plc" else {}
    return _ownership_flag(
        "NO_PSC_UNEXPLAINED", "high", 25,
        f"{_label(node)} has no PSC, statement, or exemption: ownership is unknown", node,
        **details,
    )


# ---------- Sanctions ----------
# Wording rule: never say that anyone "is sanctioned". A person must confirm every match.

def sanctions_flag(result: str, case: dict) -> dict:
    who = f"{case['who']} ({case['subject_name']})"
    entry = f"list entry '{case['list_name']}' ({case['list_entry_id']}, {case['regime']})"
    if case["matched_on"] == "company_number":
        # Not a name comparison: the list entry itself gives the number
        whose = "this company's number" if case["who"] == "the company" \
            else f"the company number of {who}"
        return make_flag(
            "SANCTIONS_MATCH", "hard_stop", 0,
            f"The UK Sanctions List gives {whose} (entry {case['list_entry_id']}, "
            f"{case['regime']}); a person must confirm", [("sanctions", case)])
    basis = f"the name of {who} is {case['similarity']}% similar to {entry}"
    if case["dob_comparison"] in ("match", "year_only"):
        basis += ", and the date of birth " + (
            "agrees" if case["dob_comparison"] == "match" else "year agrees")
    elif case["dob_comparison"] == "not_available":
        basis += "; no date of birth to compare"
    if result == "match":
        return make_flag("SANCTIONS_MATCH", "hard_stop", 0,
                         f"Strong possible match on the UK Sanctions List: {basis}; "
                         "a person must confirm", [("sanctions", case)])
    return make_flag("SANCTIONS_POSSIBLE_MATCH", "medium", 15,
                     f"Possible match on the UK Sanctions List: {basis}; a person must confirm",
                     [("sanctions", case)])


# ---------- Filing history ----------

GROUP_TEXT = {"officers": "officer changes", "owners": "owner changes", "address": "address changes",
              "name": "name changes"}


def rapid_changes(events: list[dict], created: date | None, limits: dict,
                  listed_group: bool = False) -> dict | None:
    """Many significant changes of different kinds close together.

    The first days after incorporation are ignored: setting up a company is busy by nature.
    In a listed group (the company or its owner is listed) it is only a note: board and
    ownership changes there are publicly regulated.
    """
    counted = sorted(
        (e for e in events
         if not created or (date.fromisoformat(e["date"]) - created).days >= limits["ignore_first_days"]),
        key=lambda e: e["date"])
    best = []
    for i, first in enumerate(counted):
        start = date.fromisoformat(first["date"])
        window = [e for e in counted[i:]
                  if (date.fromisoformat(e["date"]) - start).days < limits["window_days"]]
        if (len(window) >= limits["min_events"]
                and len({e["group"] for e in window}) >= limits["min_kinds"]
                and len(window) > len(best)):
            best = window
    if not best:
        return None
    counts: dict[str, int] = {}
    for e in best:
        counts[e["group"]] = counts.get(e["group"], 0) + 1
    parts = ", ".join(f"{n} {GROUP_TEXT[g][:-1] if n == 1 else GROUP_TEXT[g]}"
                      for g, n in counts.items())
    reason = (f"{len(best)} significant changes within {limits['window_days']} days "
              f"({best[0]['date']} to {best[-1]['date']}): {parts}")
    if listed_group:
        reason += " (listed group: board and ownership changes are publicly regulated)"
    return make_flag(
        "RAPID_CHANGES", "info" if listed_group else "medium", 0 if listed_group else limits["points"],
        reason,
        [("event", {**{k: e[k] for k in ("date", "kind", "description", "link")},
                    **({"filings": e["filings"]} if e.get("filings", 1) > 1 else {})})
         for e in best],
    )


# ---------- Officer flags ----------
# Each piece of evidence is one person. Wording describes a pattern and accuses nobody.

DIRECTOR_ROLE_WORDS = ("director", "llp-", "general-partner", "managing-officer", "member-of-")


def is_director(officer: dict) -> bool:
    """Directors and their equivalents (such as LLP members), but not secretaries."""
    role = officer.get("officer_role") or ""
    return any(word in role for word in DIRECTOR_ROLE_WORDS)


def is_llp_member(officer: dict) -> bool:
    return (officer.get("officer_role") or "").startswith(("llp-", "corporate-llp-"))


def is_corporate(officer: dict) -> bool:
    return (officer.get("officer_role") or "").startswith("corporate-")


def _officer_case(officer: dict, **details) -> tuple:
    return ("officer", {"name": officer.get("name"), "role": officer.get("officer_role"), **details})


def nominee_director_pattern(officer: dict, summary: dict | None, limits: dict) -> dict | None:
    if not summary or not is_director(officer):
        return None
    counts = summary["outside_group"]
    total, dissolved, short = counts["total"], counts["dissolved"], counts["short_appointments"]
    if (total < limits["min_companies_if_mostly_dissolved"]
            or dissolved / total <= limits["dissolved_share_above"]
            or short / total < limits["min_short_share"]):
        return None
    at_least = "at least " if summary["capped"] else ""
    return make_flag(
        "NOMINEE_DIRECTOR_PATTERN", "high", 25,
        f"{officer.get('name')} has {at_least}{total} other appointments "
        f"({counts['current']} current, {dissolved} dissolved, {short} short); "
        "this pattern is often seen with nominee directors",
        [_officer_case(officer, **counts)],
    )


def many_directorships(officer: dict, summary: dict | None, minimum: int) -> dict | None:
    if not summary or not is_director(officer):
        return None
    current = summary["outside_group"]["current"]
    if current < minimum:
        return None
    at_least = "at least " if summary["capped"] else ""
    return make_flag(
        "MANY_DIRECTORSHIPS", "medium", 10,
        f"{officer.get('name')} has {at_least}{current} current appointments at other companies",
        [_officer_case(officer, current=current)],
    )


def many_new_appointments(officer: dict, summary: dict | None, minimum: int) -> dict | None:
    if not summary or not is_director(officer):
        return None
    counts = summary["outside_group"]
    if counts["new_last_12_months"] < minimum:
        return None
    return make_flag(
        "MANY_NEW_APPOINTMENTS", "medium", 10,
        f"{officer.get('name')} started {counts['new_last_12_months']} other appointments "
        "in the last 12 months",
        [_officer_case(officer, new_last_12_months=counts["new_last_12_months"])],
    )


def corporate_director(officer: dict) -> dict | None:
    if not is_corporate(officer):
        return None
    number = section(officer, "identification").get("registration_number")
    return make_flag(
        "CORPORATE_DIRECTOR", "medium", 10,
        f"{officer.get('name')} ({officer.get('officer_role')}) is a company, not a person",
        [_officer_case(officer, registration_number=number)],
    )


def idv_status(officer: dict, today: date) -> tuple[str, str | None]:
    """Return (status, due date). Status is "complete", "overdue", "not_yet_due",
    "incomplete" (no due date given) or "not_provided" (the API gives no details).

    The start date is when the verification statement was supplied; the end date is when
    it was removed (9999-12-31 while it is in force).
    """
    details = section(officer, "identity_verification_details")
    if not details:
        return "not_provided", None
    start = parse_date(details.get("appointment_verification_start_on"))
    end = parse_date(details.get("appointment_verification_end_on"))
    if start and start <= today and (not end or end > today):
        return "complete", None
    due = parse_date(details.get("appointment_verification_statement_due_on"))
    if not due:
        return "incomplete", None
    return ("overdue" if due < today else "not_yet_due"), due.isoformat()


def idv_incomplete(officer: dict, today: date) -> dict | None:
    status, due = idv_status(officer, today)
    if not is_director(officer) or status != "overdue":
        return None
    return make_flag(
        "IDV_INCOMPLETE", "medium", 8,
        f"Identity verification of {officer.get('name')} is not complete (was due by {due})",
        [_officer_case(officer, due_on=due)],
    )


TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "sir", "dame", "lord", "lady", "prof",
          "professor", "rev", "revd"}


def person_name_key(name) -> str:
    """A name in one form for comparing people: "SMITH, John, Mr" (officers) and
    "Mr John Smith" (owners) both become "john smith"."""
    text = str(name or "").strip()
    if "," in text:
        surname, forenames, *rest = [p.strip() for p in text.split(",")] + [""]
        text = " ".join([forenames, surname, *rest])
    words = [w for w in re.sub(r"[^\w\s'-]", " ", text.lower()).split() if w not in TITLES]
    return " ".join(words)


def same_person(a: dict, b: dict) -> bool:
    """Same name, and the same month and year of birth when both records give one."""
    if not person_name_key(a.get("name")) or person_name_key(a.get("name")) != person_name_key(b.get("name")):
        return False
    born_a, born_b = section(a, "date_of_birth"), section(b, "date_of_birth")
    if born_a.get("year") and born_b.get("year"):
        return (born_a.get("year"), born_a.get("month")) == (born_b.get("year"), born_b.get("month"))
    return True


def owner_idv_incomplete(company: dict, psc: dict, today: date) -> dict | None:
    """An active individual owner (PSC) of the company being checked whose identity
    verification is past its due date. Same logic as for officers."""
    if not (psc.get("kind") or "").startswith("individual-"):
        return None
    status, due = idv_status(psc, today)
    if status != "overdue":
        return None
    name = psc.get("name")
    return make_flag(
        "IDV_INCOMPLETE", "medium", 8,
        f"Identity verification of {name}, an owner, is not complete (was due by {due})",
        [("ownership", {"company_number": company.get("company_number"),
                        "company_name": company.get("company_name"), "depth": 0,
                        "owner_name": name, "owner_kind": "person", "due_on": due})],
    )


def director_lives_high_risk(officer: dict) -> dict | None:
    """A director or LLP member whose country of residence (never nationality) is on the
    high-risk list. A blank or unknown country raises nothing."""
    if not is_director(officer) or is_corporate(officer):
        return None
    country = officer.get("country_of_residence")
    place = residence(country)
    if not place or not is_high_risk(place):
        return None
    return make_flag(
        "DIRECTOR_LIVES_HIGH_RISK", "medium", 15,
        f"{officer.get('name')} lives in a high-risk or secrecy jurisdiction ({place})",
        [_officer_case(officer, country_of_residence=country, jurisdiction=place)],
    )


def all_directors_overseas(officers: list[dict], foreign_owner: bool = False) -> dict | None:
    """Companies have no country of residence, so only people are considered.

    Not raised when a non-UK corporate owner is flagged: an overseas parent explains
    overseas directors, and the owner is already flagged.
    """
    if foreign_owner:
        return None
    people = [o for o in officers if is_director(o) and not is_corporate(o)]
    if not people:
        return None
    for officer in people:
        places = find_jurisdictions(officer.get("country_of_residence"))
        if not any(place != UK for place in places):
            return None  # in the UK, or not known
    who = "members" if all(is_llp_member(o) for o in people) else "directors"
    return make_flag(
        "ALL_DIRECTORS_OVERSEAS", "low", 5,
        f"All active {who} ({len(people)}) live outside the UK",
        [_officer_case(o, country_of_residence=o.get("country_of_residence")) for o in people],
    )


# ---------- Disqualified directors ----------

DISQUALIFIED_URL = "https://find-and-update.company-information.service.gov.uk/disqualified-officers/natural/{}"
DISQUALIFIED_CORPORATE_URL = ("https://find-and-update.company-information.service.gov.uk/"
                              "disqualified-officers/corporate/{}")
MATCH_BASIS = "possible match: same name and birth month/year"
# Companies have no birth date, so only the name can be compared
MATCH_BASIS_COMPANY = "possible match: same name"


def _disqualification_text(case: dict, periods: list[dict]) -> str:
    spans = "; ".join(
        f"disqualified from {p.get('from') or 'an unknown date'} until {p.get('until') or 'no end date given'}"
        + (f" ({p['reason']})" if p.get("reason") else "")
        for p in periods)
    return (f"{case['role'].capitalize()} ({case.get('display_name') or case['name']}) is a {case.get('match_basis') or MATCH_BASIS} with "
            f"{case['register_name']} on the Companies House disqualified directors register: "
            f"{spans}; see {case['url']}; a person must confirm")


def director_disqualified(case: dict, points: int) -> dict:
    """A possible match whose disqualification is in force today."""
    current = [p for p in case["disqualifications"] if p.get("current")]
    return make_flag("DIRECTOR_DISQUALIFIED", "high", points,
                     _disqualification_text(case, current), [("disqualification", case)])


def director_previously_disqualified(case: dict, points: int) -> dict:
    """A possible match whose disqualifications have all ended."""
    return make_flag("DIRECTOR_PREVIOUSLY_DISQUALIFIED", "medium", points,
                     _disqualification_text(case, case["disqualifications"]), [("disqualification", case)])


def find_red_flags(company: dict, today: date | None = None) -> list[dict]:
    """Run all profile rules on a company profile."""
    today = today or date.today()
    flags = (rule(company, today) for rule in PROFILE_RULES)
    return [flag for flag in flags if flag]
