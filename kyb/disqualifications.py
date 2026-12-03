"""Disqualified directors check: active directors and owners (PSCs), people and companies,
against the Companies House disqualified directors register.

For a person, a register entry is a candidate only when the name matches (after normalising)
AND the birth month and year agree; a name-only match is never flagged. A company has no birth
date, so its entry is a candidate when the normalised company name is exactly the same. Even a
candidate is only a possible match: the register gives no identifier that links it to an
officer or owner record.
"""
import re
from datetime import date

from kyb import rules, sanctions
from kyb.client import CompaniesHouseError
from kyb.profile import parse_date, section
from kyb.thresholds import load_thresholds

NATURAL_LINK = re.compile(r"/disqualified-officers/natural/([\w-]+)")
CORPORATE_LINK = re.compile(r"/disqualified-officers/corporate/([\w-]+)")
CORPORATE_PSC_KINDS = ("corporate-entity-", "legal-person-")

CDDA = "company-directors-disqualification-act-1986"
ACTS = {
    "company-directors-disqualification-act-1986": "Company Directors Disqualification Act 1986",
    "company-directors-disqualification-northern-ireland-order-2002":
        "Company Directors Disqualification (Northern Ireland) Order 2002",
}
# Company Directors Disqualification Act 1986: what the main sections are about
SECTIONS = {
    "2": "conviction of an indictable offence",
    "3": "persistent breaches of companies legislation",
    "4": "fraud in a winding up",
    "6": "unfit conduct as a director of an insolvent company",
    "8": "unfit conduct found after an investigation",
    "10": "wrongful or fraudulent trading",
}


# Short forms for the reference shown next to the plain text, as in "(CDDA 1986, s6)"
SHORT_ACTS = {
    CDDA: "CDDA 1986",
    "company-directors-disqualification-northern-ireland-order-2002": "CDDO (NI) 2002",
}


def _words(text: str) -> str:
    return text.replace("-", " ").capitalize()


def reason_text(item: dict) -> str:
    """Plain text with the Act section next to it:
    'unfit conduct as a director of an insolvent company (CDDA 1986, s6), by undertaking'."""
    reason = section(item, "reason")
    act = reason.get("act")
    article = bool(reason.get("article"))
    number = str(reason.get("section") or reason.get("article") or "").strip()
    long_name = ACTS.get(act, _words(act)) if act else ""
    if number:
        plain = SECTIONS[number] if act in (None, CDDA) and number in SECTIONS and not article else long_name
        short = SHORT_ACTS.get(act, long_name) if act else ""
        ref = ", ".join(p for p in (short, f"{'art' if article else 's'}{number}") if p)
        text = f"{plain} ({ref})" if plain else ref
    else:
        text = long_name
    if item.get("undertaken_on"):
        text += (", " if text else "") + "by undertaking"
    return text


def _day(value) -> str | None:
    """The register gives dates as timestamps ('1982-03-02T00:00:00'): keep the date part."""
    return str(value)[:10] if value else None


def _birth(value) -> tuple:
    """(year, month) from a date or timestamp string, or a {year, month} section."""
    if isinstance(value, dict):
        return (value.get("year"), value.get("month"))
    born = parse_date(_day(value))
    return (born.year, born.month) if born else (None, None)


class DisqualificationChecks:
    """Builds `flags` and `summary` ({checked, people_checked, notes})."""

    def __init__(self, client, officers: list[dict], pscs: list[dict], today: date,
                 limits: dict | None = None):
        self.client, self.today = client, today
        self.limits = limits or load_thresholds()["disqualifications"]
        self.flags: list[dict] = []
        self.notes: list[str] = []
        subjects = self._people(officers, pscs) + self._companies(officers, pscs)
        checked = True
        for subject in subjects:
            try:
                if subject["kind"] == "company":
                    self._check_company(subject)
                else:
                    self._check(subject)
            except CompaniesHouseError as e:
                checked = False
                self.notes.append(f"The disqualified directors register could not be searched: {e}")
                break
        # "people_checked" counts every name searched, companies included
        self.summary = {"checked": checked, "people_checked": len(subjects), "notes": self.notes}

    @staticmethod
    def _merge(found: list[dict], subject: dict, same) -> None:
        """Add a subject, or add its role to the one already there: one search each."""
        existing = next((s for s in found if same(s, subject)), None)
        if existing is None:
            found.append(subject)
        elif subject["role"] not in existing["role"]:
            existing["role"] += f" and {subject['role']}"

    @staticmethod
    def _people(officers: list[dict], pscs: list[dict]) -> list[dict]:
        """Directors and individual owners, each person once. Without a birth month and year
        a match could never be more than name-only, so there is nothing to search."""
        candidates = [
            {"kind": "person", "name": o.get("name"), "query": sanctions.companies_house_name(o.get("name")),
             "role": "an LLP member" if rules.is_llp_member(o) else "a director",
             "date_of_birth": o.get("date_of_birth")}
            for o in officers
            if rules.is_director(o) and not rules.is_corporate(o) and not o.get("resigned_on")
        ] + [
            {"kind": "person", "name": p.get("name"), "query": p.get("name"), "role": "an owner",
             "date_of_birth": p.get("date_of_birth")}
            for p in pscs
            if (p.get("kind") or "").startswith("individual") and not p.get("ceased_on")
        ]
        people: list[dict] = []
        for person in candidates:
            if not all(_birth(section(person, "date_of_birth"))) or not rules.person_name_key(person["name"]):
                continue
            DisqualificationChecks._merge(people, person, rules.same_person)
        return people

    @staticmethod
    def _companies(officers: list[dict], pscs: list[dict]) -> list[dict]:
        """Corporate directors and company or legal-person owners, each name once."""
        candidates = [
            {"kind": "company", "name": o.get("name"), "query": o.get("name"),
             "role": "a corporate LLP member" if rules.is_llp_member(o) else "a corporate director"}
            for o in officers
            if rules.is_director(o) and rules.is_corporate(o) and not o.get("resigned_on")
        ] + [
            {"kind": "company", "name": p.get("name"), "query": p.get("name"), "role": "a corporate owner"}
            for p in pscs
            if (p.get("kind") or "").startswith(CORPORATE_PSC_KINDS) and not p.get("ceased_on")
        ]
        companies: list[dict] = []
        for company in candidates:
            company["key"] = sanctions.normalise_name(company["name"], person=False)
            if company["key"]:
                DisqualificationChecks._merge(companies, company, lambda a, b: a["key"] == b["key"])
        return companies

    def _check(self, person: dict) -> None:
        key = rules.person_name_key(person["name"])
        born = _birth(section(person, "date_of_birth"))
        items = self.client.search_disqualified_officers(person["query"], self.limits["search_results"])
        for item in items:
            match = NATURAL_LINK.fullmatch(section(item, "links").get("self") or "")
            if not match or rules.person_name_key(item.get("title")) != key:
                continue
            if _birth(item.get("date_of_birth")) != born:
                continue  # name only: never flagged
            record = self.client.get_disqualified_officer(match[1]) or {}
            born_on = {"year": born[0], "month": born[1]}
            self._flag(person, item, record, {
                "date_of_birth": born_on, "officer_id": match[1], "match_basis": rules.MATCH_BASIS,
                "url": rules.DISQUALIFIED_URL.format(match[1])})

    def _check_company(self, company: dict) -> None:
        items = self.client.search_disqualified_officers(company["query"], self.limits["search_results"])
        for item in items:
            match = CORPORATE_LINK.fullmatch(section(item, "links").get("self") or "")
            if not match or sanctions.normalise_name(item.get("title"), person=False) != company["key"]:
                continue
            record = self.client.get_disqualified_corporate_officer(match[1]) or {}
            self._flag(company, item, record, {
                "officer_id": match[1], "match_basis": rules.MATCH_BASIS_COMPANY,
                "url": rules.DISQUALIFIED_CORPORATE_URL.format(match[1])})

    def _flag(self, subject: dict, item: dict, record: dict, details: dict) -> None:
        periods = []
        for d in record.get("disqualifications") or []:
            until = parse_date(_day(d.get("disqualified_until")))
            periods.append({
                "from": _day(d.get("disqualified_from")),
                "until": _day(d.get("disqualified_until")),
                # No end date (such as a sanctions disqualification, s3A) counts as in force
                "current": until is None or until >= self.today,
                "reason": reason_text(d),
                "company_names": d.get("company_names") or [],
            })
        if not periods:
            return
        case = {
            "name": subject["name"],
            "display_name": subject["query"],
            "role": subject["role"],
            "subject_kind": subject["kind"],
            "register_name": item.get("title"),
            **details,
            "disqualifications": periods,
        }
        if any(p["current"] for p in periods):
            flag = rules.director_disqualified(case, self.limits["current_points"])
        else:
            flag = rules.director_previously_disqualified(case, self.limits["ended_points"])
        rules.add_flag(self.flags, flag)
