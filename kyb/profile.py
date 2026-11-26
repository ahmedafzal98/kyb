"""Reads the company profile response safely. Most profile fields are optional."""
from datetime import date

from kyb import sic

ADDRESS_PARTS = (
    "care_of", "po_box", "premises", "address_line_1", "address_line_2",
    "locality", "region", "postal_code", "country",
)


def section(data: dict, key: str) -> dict:
    """Return a nested object, or an empty dict if it is missing or null."""
    value = data.get(key)
    return value if isinstance(value, dict) else {}


def parse_date(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def age_in_months(start: date, today: date) -> int:
    """Number of complete months between two dates (0 if start is in the future)."""
    months = (today.year - start.year) * 12 + today.month - start.month
    if today.day < start.day:
        months -= 1
    return max(months, 0)


def _count(number: int, unit: str) -> str:
    return f"{number} {unit}" if number == 1 else f"{number} {unit}s"


def format_age(months: int) -> str:
    """Format an age in months, for example '78 years 11 months'."""
    years, rest = divmod(months, 12)
    if not years:
        return _count(rest, "month")
    if not rest:
        return _count(years, "year")
    return f"{_count(years, 'year')} {_count(rest, 'month')}"


def within_months(past: date, today: date, months: int) -> bool:
    """True if `past` is at most `months` months before today. The exact day counts."""
    age = age_in_months(past, today)
    return age < months or (age == months and past.day == today.day)


def format_address(address: dict) -> str:
    return ", ".join(str(address[part]) for part in ADDRESS_PARTS if address.get(part))


def accounts_overdue(company: dict) -> tuple[str, bool]:
    """Return (field path used, is overdue).

    The API spec deprecates accounts.overdue in favour of accounts.next_accounts.overdue,
    so read the new field first and fall back to the old one.
    """
    accounts = section(company, "accounts")
    overdue = section(accounts, "next_accounts").get("overdue")
    if overdue is not None:
        return "accounts.next_accounts.overdue", overdue is True
    return "accounts.overdue", accounts.get("overdue") is True


def build_company_summary(company: dict, number: str, today: date) -> dict:
    accounts = section(company, "accounts")
    next_accounts = section(accounts, "next_accounts")
    last_accounts = section(accounts, "last_accounts")
    confirmation = section(company, "confirmation_statement")
    created = parse_date(company.get("date_of_creation"))

    return {
        "company_number": company.get("company_number") or number,
        "company_name": company.get("company_name") or "",
        "company_status": company.get("company_status") or "",
        "type": company.get("type"),
        "date_of_creation": company.get("date_of_creation"),
        "date_of_cessation": company.get("date_of_cessation"),
        "age_months": age_in_months(created, today) if created else None,
        "registered_office_address": format_address(section(company, "registered_office_address")),
        "sic_codes": company.get("sic_codes") or [],
        "sic_descriptions": [
            {"code": code, "description": sic.describe(code)} for code in sic.company_codes(company)
        ],
        "accounts": {
            "overdue": accounts_overdue(company)[1],
            "next_due": next_accounts.get("due_on") or accounts.get("next_due"),
            "last_made_up_to": last_accounts.get("period_end_on") or last_accounts.get("made_up_to"),
        },
        "confirmation_statement": {
            "overdue": confirmation.get("overdue") is True,
            "next_due": confirmation.get("next_due"),
        },
        "registered_office_is_in_dispute": company.get("registered_office_is_in_dispute") is True,
        "undeliverable_registered_office_address":
            company.get("undeliverable_registered_office_address") is True,
        "has_insolvency_history": company.get("has_insolvency_history") is True,
        "has_been_liquidated": company.get("has_been_liquidated") is True,
        "previous_company_names": [
            {key: name.get(key) for key in ("name", "effective_from", "ceased_on")}
            for name in company.get("previous_company_names") or []
        ],
    }
