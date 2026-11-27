"""Summarises the other companies of each active officer.

Counts are per company: two roles at one company count once. The company being checked
is left out. Uses the API client passed in, which caches responses.
"""
import re
from datetime import date

from kyb import rules
from kyb.jurisdictions import normalise_text
from kyb.profile import parse_date, section, within_months
from kyb.thresholds import load_thresholds

# Company statuses where an appointment has ended with the company
ENDED_STATUSES = ("dissolved", "closed", "converted-closed", "removed")


def first_word(name) -> str:
    words = normalise_text(name).split()
    if words[:1] == ["the"]:
        words = words[1:]
    return words[0] if words else ""


def postcode(company: dict) -> str:
    value = section(company, "registered_office_address").get("postal_code")
    return re.sub(r"\s", "", str(value or "")).upper()


def appointments_link(officer: dict) -> str | None:
    link = section(section(officer, "links"), "officer").get("appointments")
    return link if re.fullmatch(r"/officers/[\w-]+/appointments", str(link or "")) else None


def count_companies(companies: list[dict]) -> dict:
    active = sum(c["status"] == "active" for c in companies)
    dissolved = sum(c["status"] == "dissolved" for c in companies)
    return {
        "total": len(companies),
        "current": sum(c["current"] for c in companies),
        "active": active,
        "dissolved": dissolved,
        "other": len(companies) - active - dissolved,
        "new_last_12_months": sum(c["new"] for c in companies),
        "short_appointments": sum(c["short"] for c in companies),
        "resigned": sum(c["resigned"] for c in companies),
    }


class OfficerChecks:
    """Builds `summaries` (one per active officer, None if not available), `notes` and `flags`."""

    def __init__(self, client, company: dict, officers: list[dict], group_numbers: set,
                 today: date, thresholds: dict | None = None, foreign_owner: bool = False,
                 pscs: list[dict] = ()):
        self.client, self.company, self.today = client, company, today
        self.pscs = [p for p in pscs if not p.get("ceased") and not p.get("ceased_on")]
        self.foreign_owner = foreign_owner
        self.group_numbers = group_numbers
        self.limits = thresholds or load_thresholds()
        self.notes: list[str] = []
        self.flags: list[dict] = []
        self._lookups: dict[str, bool] = {}

        max_officers = self.limits["max_officers_per_report"]
        if len(officers) > max_officers:
            self.notes.append(
                f"Appointments were checked for the first {max_officers} of "
                f"{len(officers)} active officers"
            )
        self.summaries = [
            self._summary(o) if i < max_officers else None for i, o in enumerate(officers)
        ]
        self._collect_flags(officers)

    # ---------- Data ----------

    def _summary(self, officer: dict) -> dict | None:
        link = appointments_link(officer)
        data = self.client.get_appointments(
            link, self.limits["max_appointments_per_officer"]) if link else None
        if not data:
            self.notes.append(f"Appointments of {officer.get('name')} are not available")
            return None

        items, total = data["items"], data["total_results"]
        capped = total > len(items)
        if capped:
            note = (f"Only {len(items)} of {total} appointments of {officer.get('name')} "
                    "were checked, so the counts are too low")
            if note not in self.notes:
                self.notes.append(note)

        companies = self._companies(items)
        outside = [c for c in companies if not c["same_group"]]
        return {
            **count_companies(companies),
            "same_group": len(companies) - len(outside),
            "outside_group": count_companies(outside),
            "appointments_found": total,
            "capped": capped,
        }

    def _companies(self, items: list[dict]) -> list[dict]:
        """Group appointments by company, without the company being checked."""
        by_number: dict[str, list[dict]] = {}
        for item in items:
            number = section(item, "appointed_to").get("company_number")
            if number and number != self.company.get("company_number"):
                by_number.setdefault(number, []).append(item)

        result = []
        for number, entries in by_number.items():
            target = section(entries[0], "appointed_to")
            starts = [parse_date(e.get("appointed_on")) for e in entries]
            resigned = all(e.get("resigned_on") for e in entries)
            # A change of role at the same company is not a new company
            first = None if None in starts else min(starts)
            result.append({
                "status": target.get("company_status"),
                "new": bool(first and within_months(
                    first, self.today, self.limits["new_appointment_months"])),
                "short": any(self._is_short(e) for e in entries),
                "resigned": resigned,
                "current": not resigned and target.get("company_status") not in ENDED_STATUSES,
                "same_group": self._same_group(number, target.get("company_name")),
            })
        return result

    def _is_short(self, entry: dict) -> bool:
        start, end = parse_date(entry.get("appointed_on")), parse_date(entry.get("resigned_on"))
        return bool(start and end and end >= start and within_months(
            start, end, self.limits["short_appointment_months"]))

    def _same_group(self, number: str, name) -> bool:
        if number in self.group_numbers:
            return True
        word = first_word(self.company.get("company_name"))
        home = postcode(self.company)
        if not word or not home or first_word(name) != word:
            return False
        # Appointments do not include the company's own address, so read its profile
        if number not in self._lookups:
            limit = self.limits["max_group_lookups_per_report"]
            if len(self._lookups) >= limit:
                note = f"Same-group checks stopped after {limit} company lookups"
                if note not in self.notes:
                    self.notes.append(note)
                return False
            profile = self.client.get_company(number) or {}
            self._lookups[number] = postcode(profile) == home
        return self._lookups[number]

    # ---------- Flags ----------

    def _collect_flags(self, officers: list[dict]) -> None:
        # A missing status is not treated as inactive
        status = self.company.get("company_status")
        company_ok = not status or status in rules.OK_STATUSES
        for officer, summary in zip(officers, self.summaries):
            for flag in (
                rules.nominee_director_pattern(officer, summary, self.limits["nominee_pattern"]),
                rules.many_directorships(officer, summary, self.limits["min_current_companies"]),
                rules.many_new_appointments(officer, summary, self.limits["min_new_companies"]),
                rules.corporate_director(officer),
                rules.idv_incomplete(officer, self.today) if company_ok else None,
                rules.director_lives_high_risk(officer),
            ):
                if flag:
                    rules.add_flag(self.flags, flag)
        if company_ok:
            self._owner_idv(officers)
        overseas = rules.all_directors_overseas(officers, self.foreign_owner)
        if overseas:
            self.flags.append(overseas)

    def _owner_idv(self, officers: list[dict]) -> None:
        """Individual owners with overdue identity verification. A person who is also an
        officer and is already flagged as one counts once."""
        flagged = [o for o in officers
                   if rules.is_director(o) and rules.idv_status(o, self.today)[0] == "overdue"]
        for psc in self.pscs:
            if any(rules.same_person(psc, o) for o in flagged):
                continue
            flag = rules.owner_idv_incomplete(self.company, psc, self.today)
            if flag:
                rules.add_flag(self.flags, flag)
