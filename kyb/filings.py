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


def merge_duplicates(events: list[dict]) -> list[dict]:
    """The same change (same date, kind and person or detail) filed more than once is one
    event. `filings` says how many filings were found, and `links` lists them all."""
    merged: dict[tuple, dict] = {}
    for e in events:
        key = (e["date"], e["kind"], e["description"])
        if key not in merged:
            merged[key] = e
            continue
        first = merged[key]
        first["filings"] = first.get("filings", 1) + 1
        first["links"] = first.get("links", [first["link"]]) + [e["link"]]
    return list(merged.values())


ADDED = {"director_appointed": "director", "secretary_appointed": "secretary", "owner_added": "owner"}
REMOVED = {"director_left": "director", "secretary_left": "secretary", "owner_removed": "owner"}
REPLACED_TEXT = {"director": "Director replaced", "secretary": "Secretary replaced",
                 "owner": "Owner replaced", "officer": "Officer replaced"}


def _name(event: dict) -> str | None:
    _, _, detail = event["description"].partition(": ")
    return detail or None


def pair_replacements(events: list[dict]) -> list[dict]:
    """Within one group, one removal and one addition on the same date become one
    "replaced" event. Additions or removals beyond the pairs stay separate events."""
    result, slots = [], {}
    for e in events:
        if e["kind"] in ADDED or e["kind"] in REMOVED:
            slots.setdefault((e["date"], e["group"]), ([], []))[e["kind"] in REMOVED].append(e)
        else:
            result.append(e)
    for (when, group), (added, removed) in slots.items():
        # Pair the same role first (director with director), then any role in the group
        pairs = []
        for a in list(added):
            match = next((r for r in removed if REMOVED[r["kind"]] == ADDED[a["kind"]]), None)
            if match:
                pairs.append((a, match)); added.remove(a); removed.remove(match)
        while added and removed:
            pairs.append((added.pop(0), removed.pop(0)))
        for a, r in pairs:
            role = ADDED[a["kind"]] if ADDED[a["kind"]] == REMOVED[r["kind"]] else "officer"
            names = [n for n in (f"{_name(r)} left" if _name(r) else None,
                                 f"{_name(a)} joined" if _name(a) else None) if n]
            text = REPLACED_TEXT[role]
            result.append({
                **a, "kind": f"{role}_replaced",
                "description": f"{text}: {', '.join(names)}" if names else text,
                "filing_type": f"{r['filing_type']}+{a['filing_type']}",
                "links": [r["link"], a["link"]],
            })
        result.extend(added + removed)
    return result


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

    events = pair_replacements(merge_duplicates([e for e in (to_event(i, number) for i in items) if e]))
    events = [e for e in events if within_months(date.fromisoformat(e["date"]), today, months)
              and date.fromisoformat(e["date"]) <= today]
    events.sort(key=lambda e: e["date"], reverse=True)
    return {"months": months, "events": events, "pages_read": pages, "capped": capped}


# ---------- How a dissolved company ended ----------
# The final Gazette notice says how it was dissolved. Its type (GAZ2) is the same for a
# compulsory strike-off and a dissolution after liquidation, so the description decides.
DISSOLUTION_DESCRIPTIONS = {
    "gazette-dissolved-voluntary": "voluntary_strike_off",
    "gazette-dissolved-compulsory": "compulsory_strike_off",
    "gazette-dissolved-compulsary": "compulsory_strike_off",   # Companies House's own spelling
    "gazette-dissolved-liquidation": "after_liquidation",
    "gazette-dissolved-statutory-instrument": "statutory_instrument",
}
DISSOLUTION_TEXT = {
    "voluntary_strike_off": "The company applied to be struck off the register (voluntary strike-off)",
    "compulsory_strike_off": "Companies House struck the company off the register (compulsory strike-off), "
                             "usually because it did not file accounts or confirmation statements",
    "after_liquidation": "The company was dissolved after liquidation",
    "statutory_instrument": "The company was dissolved by statutory instrument",
    "unknown": "The filing history does not say how the company was dissolved",
}


def dissolution_details(client, company: dict) -> dict | None:
    """How and when a dissolved company ended, or None if it is not dissolved."""
    if company.get("company_status") != "dissolved":
        return None
    number = company.get("company_number")
    data = client.get_filing_history_page(number, "gazette,dissolution", 0, 25) or {}
    items = data.get("items") or []
    final = next((i for i in items if i.get("description") in DISSOLUTION_DESCRIPTIONS), None)
    applied = any(filing_type(i) in ("DS01", "LLDS01") for i in items)
    if final:
        kind = DISSOLUTION_DESCRIPTIONS[final["description"]]
    else:
        # No final notice found: a strike-off application or a voluntary notice still tells
        kind = "voluntary_strike_off" if applied or any(i.get("type") == "GAZ2(A)" for i in items) else "unknown"
    tx = (final or {}).get("transaction_id")
    base = FILING_URL.format(number=number)
    return {
        "kind": kind,
        "date": company.get("date_of_cessation") or (final or {}).get("date"),
        "description": DISSOLUTION_TEXT[kind],
        "applied_to_strike_off": applied,
        "link": f"{base}/{tx}/document?format=pdf&download=0" if tx else base,
    }
