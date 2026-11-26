"""Filing history: significant changes and the timeline.

Only filings that change who runs or owns the company, where it is, or what it is called
are significant. Accounts, confirmation statements, capital, charges, corrections and
changes to a person's own details (such as a new home address) are not.
"""
import re
from datetime import date

from kyb.profile import parse_date, within_months

# Categories asked from the API: everything else is never significant
CATEGORIES = "officers,persons-with-significant-control,address,change-of-name"
FILING_URL = "https://find-and-update.company-information.service.gov.uk/company/{number}/filing-history"

# Filing type -> (event kind, group, text). The group is used to count different kinds.
# LLP ("LL") and Scottish limited partnership ("SLP") forms use the same codes with a prefix.
FILING_TYPES = {
    "AP01": ("director_appointed", "officers", "Director appointed"),
    "AP02": ("director_appointed", "officers", "Corporate director appointed"),
    "AP03": ("secretary_appointed", "officers", "Secretary appointed"),
    "AP04": ("secretary_appointed", "officers", "Corporate secretary appointed"),
    "TM01": ("director_left", "officers", "Director left"),
    "TM02": ("secretary_left", "officers", "Secretary left"),
    "PSC01": ("owner_added", "owners", "Owner added (individual)"),
    "PSC02": ("owner_added", "owners", "Owner added (company)"),
    "PSC03": ("owner_added", "owners", "Owner added (other)"),
    "PSC07": ("owner_removed", "owners", "Owner removed"),
    "PSC08": ("owner_changed", "owners", "Statement that no owner can be identified"),
    "PSC09": ("owner_changed", "owners", "Ownership statement withdrawn"),
    "AD01": ("address_changed", "address", "Registered office moved"),
    "RP05": ("address_changed", "address", "Companies House default address applied"),
    "CERTNM": ("name_changed", "name", "Company name changed"),
    # Legacy forms (before October 2009)
    "288A": ("director_appointed", "officers", "Officer appointed"),
    "288B": ("director_left", "officers", "Officer left"),
    "287": ("address_changed", "address", "Registered office moved"),
}
# Corrections of earlier filings are not new events
IGNORED_SUBCATEGORIES = ("document-replacement",)

# Where the date of the change itself is, if the filing gives it
DATE_FIELDS = ("appointment_date", "termination_date", "notification_date", "cessation_date",
               "change_date")


def filing_type(item: dict) -> str:
    code = str(item.get("type") or "").upper()
    for prefix in ("SLP", "LL"):
        if code.startswith(prefix) and code[len(prefix):] in FILING_TYPES:
            return code[len(prefix):]
    return code


def _detail(values: dict) -> str | None:
    for key in ("officer_name", "psc_name", "new_address", "default_address"):
        if values.get(key):
            return str(values[key]).strip(" ,")
    text = values.get("description")  # name changes: "Company name changed x\certificate ..."
    if text:
        return re.split(r"\\", str(text))[0].replace("Company name changed", "").strip() or None
    return None


def to_event(item: dict, company_number: str) -> dict | None:
    """Return a significant event for a filing, or None."""
    if item.get("subcategory") in IGNORED_SUBCATEGORIES:
        return None
    mapped = FILING_TYPES.get(filing_type(item))
    if not mapped:
        return None
    kind, group, text = mapped
    values = item.get("description_values") or {}
    when = next((parse_date(values.get(f)) for f in DATE_FIELDS if parse_date(values.get(f))),
                None) or parse_date(item.get("date"))
    if not when:
        return None
    detail = _detail(values)
    if kind == "name_changed" and detail:
        detail = f"previously {detail}"
    tx = item.get("transaction_id")
    base = FILING_URL.format(number=company_number)
    return {
        "date": when.isoformat(),
        "kind": kind,
        "group": group,
        "description": f"{text}: {detail}" if detail else text,
        "filing_type": item.get("type"),
        "filed_on": item.get("date"),
        "link": f"{base}/{tx}/document?format=pdf&download=0" if tx else base,
    }


def build_timeline(client, company: dict, today: date, limits: dict) -> dict:
    """Significant events in the lookback period, newest first."""
    number = company.get("company_number")
    months, per_page, max_pages = limits["lookback_months"], limits["page_size"], limits["max_pages"]
    items, pages, capped = [], 0, False
    while True:
        data = client.get_filing_history_page(number, CATEGORIES, len(items), per_page)
        pages += 1
        page = (data or {}).get("items") or []
        items.extend(page)
        total = (data or {}).get("total_count") or 0
        if not page or len(items) >= total:
            break
        # Filings come newest first: stop once a page reaches back past the lookback period
        oldest = parse_date(page[-1].get("date"))
        if oldest and not within_months(oldest, today, months):
            break
        if pages >= max_pages:
            capped = True
            break

    events = [e for e in (to_event(i, number) for i in items) if e]
    events = [e for e in events if within_months(date.fromisoformat(e["date"]), today, months)
              and date.fromisoformat(e["date"]) <= today]
    events.sort(key=lambda e: e["date"], reverse=True)
    return {"months": months, "events": events, "pages_read": pages, "capped": capped}
