"""Disqualified directors check: active directors and individual owners (PSCs) against the
Companies House disqualified directors register.

A register entry is a candidate only when the name matches (after normalising) AND the birth
month and year agree. A name-only match is never flagged. Even a candidate is only a possible
match: the register gives no identifier that links it to an officer or owner record.
"""
import re
from datetime import date

from kyb import rules, sanctions
from kyb.client import CompaniesHouseError
from kyb.profile import parse_date, section
from kyb.thresholds import load_thresholds

NATURAL_LINK = re.compile(r"/disqualified-officers/natural/([\w-]+)")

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


def _birth(value) -> tuple:
    """(year, month) from a date string or a {year, month} section."""
    if isinstance(value, dict):
        return (value.get("year"), value.get("month"))
    born = parse_date(value) if value else None
    return (born.year, born.month) if born else (None, None)


class DisqualificationChecks:
    """Builds `flags` and `summary` ({checked, people_checked, notes})."""

    def __init__(self, client, officers: list[dict], pscs: list[dict], today: date,
                 limits: dict | None = None):
        self.client, self.today = client, today
        self.limits = limits or load_thresholds()["disqualifications"]
        self.flags: list[dict] = []
        self.notes: list[str] = []
        people = self._people(officers, pscs)
        checked = True
        for person in people:
            try:
                self._check(person)
            except CompaniesHouseError as e:
                checked = False
                self.notes.append(f"The disqualified directors register could not be searched: {e}")
                break
        self.summary = {"checked": checked, "people_checked": len(people), "notes": self.notes}

    @staticmethod
    def _people(officers: list[dict], pscs: list[dict]) -> list[dict]:
        """Directors and individual owners, each person once. Without a birth month and year
        a match could never be more than name-only, so there is nothing to search."""
        candidates = [
            {"name": o.get("name"), "query": sanctions.companies_house_name(o.get("name")),
             "role": "an LLP member" if rules.is_llp_member(o) else "a director",
             "date_of_birth": o.get("date_of_birth")}
            for o in officers
            if rules.is_director(o) and not rules.is_corporate(o) and not o.get("resigned_on")
        ] + [
            {"name": p.get("name"), "query": p.get("name"), "role": "an owner",
             "date_of_birth": p.get("date_of_birth")}
            for p in pscs
            if (p.get("kind") or "").startswith("individual") and not p.get("ceased_on")
        ]
        people: list[dict] = []
        for person in candidates:
            if not all(_birth(section(person, "date_of_birth"))) or not rules.person_name_key(person["name"]):
                continue
            same = next((p for p in people if rules.same_person(p, person)), None)
            if same:
                if person["role"] not in same["role"]:
                    same["role"] += f" and {person['role']}"
                continue
            people.append(person)
        return people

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
            self._flag(person, match[1], item)

    def _flag(self, person: dict, officer_id: str, item: dict) -> None:
        record = self.client.get_disqualified_officer(officer_id) or {}
        periods = []
        for d in record.get("disqualifications") or []:
            until = parse_date(d.get("disqualified_until"))
            periods.append({
                "from": d.get("disqualified_from"),
                "until": d.get("disqualified_until"),
                "current": until is None or until >= self.today,
                "reason": reason_text(d),
                "company_names": d.get("company_names") or [],
            })
        if not periods:
            return
        case = {
            "name": person["name"],
            "display_name": person["query"],
            "role": person["role"],
            "date_of_birth": {"year": _birth(section(person, "date_of_birth"))[0],
                              "month": _birth(section(person, "date_of_birth"))[1]},
            "register_name": item.get("title"),
            "officer_id": officer_id,
            "match_basis": rules.MATCH_BASIS,
            "url": rules.DISQUALIFIED_URL.format(officer_id),
            "disqualifications": periods,
        }
        if any(p["current"] for p in periods):
            flag = rules.director_disqualified(case, self.limits["current_points"])
        else:
            flag = rules.director_previously_disqualified(case, self.limits["ended_points"])
        rules.add_flag(self.flags, flag)
