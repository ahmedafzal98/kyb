"""Turns flags into a score, a level and a plain-English explanation.

Templates only. Wording describes facts and accuses nobody.
"""
from kyb.ownership import walk
from kyb.thresholds import load_thresholds

MAX_FACTORS = 3


def unique_flags(flags: list[dict]) -> list[dict]:
    """One flag per code: if a code appears twice, keep the one with the most points."""
    best: dict[str, dict] = {}
    for flag in flags:
        if flag["code"] not in best or flag["points"] > best[flag["code"]]["points"]:
            best[flag["code"]] = flag
    return list(best.values())


def score_flags(flags: list[dict], limits: dict) -> int:
    return min(sum(f["points"] for f in unique_flags(flags)), limits["max_score"])


def risk_level(score: int, flags: list[dict], limits: dict) -> str:
    # Intended: a hard stop (for example a dissolved company) is High even when its score
    # is low. Hard-stop flags carry 0 points, so the score shows only the other flags.
    if any(f["severity"] == "hard_stop" for f in flags) or score >= limits["high_from"]:
        return "High"
    return "Medium" if score >= limits["medium_from"] else "Low"


def top_flags(flags: list[dict]) -> list[dict]:
    """The flags that matter most: hard stops first, then by points. Info flags are left out."""
    counted = [f for f in unique_flags(flags) if f["severity"] == "hard_stop" or f["points"] > 0]
    return sorted(counted, key=lambda f: (f["severity"] != "hard_stop", -f["points"]))


# ---------- Wording ----------

def join(parts: list[str]) -> str:
    if len(parts) < 3:
        # A clause with its own comma needs one before "and"
        return (", and " if any("," in part for part in parts[:-1]) else " and ").join(parts)
    return ", ".join(parts[:-1]) + ", and " + parts[-1]


def _values(flag: dict) -> list:
    return [e["value"] for e in flag["evidence"]]


def _fields(flag: dict) -> list:
    return [e["field"] for e in flag["evidence"]]


def _lower(text: str) -> str:
    return text[:1].lower() + text[1:]


def _owners(flag: dict, one: str, several: str) -> str:
    count = len(flag["evidence"])
    return one if count == 1 else several.format(count)


def _place(name: str) -> str:
    """'the United States', 'the Bahamas', but 'Belize'."""
    plural = name.endswith(("Islands", "States", "Emirates", "Grenadines"))
    return f"the {name}" if plural or name in ("Bahamas", "Netherlands", "Philippines") else name


def _registered_in(flag: dict) -> str:
    """'an owner is registered in Belize', 'an owner lives in Russia', or both."""
    values = _values(flag)
    people = [v for v in values if v.get("owner_kind") == "person"]
    others = [v for v in values if v.get("owner_kind") != "person"]
    parts = []
    if others:
        places = join(sorted({_place(v["jurisdiction"]) for v in others}))
        legal = all(v.get("owner_kind") == "legal_person" for v in others)
        verb = "governed by law in" if legal else "registered in"
        parts.append((f"an owner is {verb}" if len(others) == 1 else f"{len(others)} owners are {verb}")
                     + f" {places}")
    if people:
        places = join(sorted({_place(v["jurisdiction"]) for v in people}))
        parts.append(("an owner lives" if len(people) == 1 else f"{len(people)} owners live")
                     + f" in {places}")
    return join(parts)


def _sanctions_match(flag: dict) -> str:
    by_number = [v for v in _values(flag) if v["matched_on"] == "company_number"]
    if by_number:
        whose = "its company number" if by_number[0]["who"] == "the company" \
            else "the company number of " + by_number[0]["who"]
        return (f"the UK Sanctions List gives {whose} (entry {by_number[0]['list_entry_id']}), "
                "which a person must confirm")
    return "there is a strong possible match on the UK Sanctions List, which a person must confirm"


def _address(flag: dict) -> str:
    if "registered_office_address" in _fields(flag):
        return "Companies House moved it to its default address"
    return "its " + _lower(flag["reason"])


def _insolvency(flag: dict) -> str:
    if _fields(flag) == ["company_status"]:
        return "it is in an insolvency process"
    return "it has an insolvency record"


def _no_psc(flag: dict) -> str:
    first = _values(flag)[0]
    who = "its ownership" if first["depth"] == 0 else f"the ownership of {first['company_name']}"
    return f"{who} is not explained by a PSC, statement, or exemption"


def _person(value: dict) -> str:
    return "an LLP member" if "llp" in (value["role"] or "") else "a director"


def _directors(flag: dict) -> str:
    """'members' when every person in the evidence is an LLP member."""
    roles = [v.get("role") or "" for v in _values(flag)]
    return "members" if roles and all("llp" in r for r in roles) else "directors"


def _nominee(flag: dict) -> str:
    values = _values(flag)
    if len(values) > 1:
        return f"{len(values)} directors have many other appointments, mostly dissolved"
    return (f"{_person(values[0])} has {values[0]['total']} other appointments, "
            f"{values[0]['dissolved']} dissolved")


def _many_directorships(flag: dict) -> str:
    values = _values(flag)
    if len(values) > 1:
        return f"{len(values)} directors have many current appointments at other companies"
    return f"{_person(values[0])} has {values[0]['current']} current appointments at other companies"


def _many_new(flag: dict) -> str:
    values = _values(flag)
    if len(values) > 1:
        return f"{len(values)} directors started several new appointments in the last 12 months"
    return (f"{_person(values[0])} started {values[0]['new_last_12_months']} other appointments "
            "in the last 12 months")


def _parent(flag: dict) -> str:
    values = _values(flag)
    if len(values) > 1:
        return f"{len(values)} companies in its ownership chain are not active"
    return (f"{values[0]['company_name']}, in its ownership chain, "
            f"has status '{values[0]['company_status']}'")



def _idv(flag: dict) -> str:
    """'a director's identity verification is past its due date', or for owners (PSCs)
    'an owner's ...', or 'identity verification of 2 directors and an owner is ...'."""
    officers = [e["value"] for e in flag["evidence"] if e["field"] == "officer"]
    owners = [e["value"] for e in flag["evidence"] if e["field"] == "ownership"]
    member = bool(officers) and all("llp" in (v.get("role") or "") for v in officers)
    one, many = ("a member", "members") if member else ("a director", "directors")
    if len(officers) + len(owners) == 1:
        who = f"{one}'s" if officers else "an owner's"
        return f"{who} identity verification is past its due date"
    parts = []
    if officers:
        parts.append(one if len(officers) == 1 else f"{len(officers)} {many}")
    if owners:
        parts.append("an owner" if len(owners) == 1 else f"{len(owners)} owners")
    return f"identity verification of {join(parts)} is past its due date"


def _director_high_risk(flag: dict) -> str:
    values = _values(flag)
    places = join(sorted({_place(v["jurisdiction"]) for v in values}))
    if len(values) == 1:
        return f"{_person(values[0])} lives in a high-risk or secrecy jurisdiction ({places})"
    who = "members" if _directors(flag) == "members" else "directors"
    return f"{len(values)} {who} live in high-risk or secrecy jurisdictions ({places})"

def _disqualified_basis(flag: dict) -> str:
    """What was compared: companies have no birth date, so only their name."""
    companies = {v.get("subject_kind") == "company" for v in _values(flag)}
    if companies == {True}:
        return "same name"
    if companies == {False}:
        return "same name and birth month/year"
    return "same name, and birth month/year for people"


# A short clause for each flag code. Codes without one use the flag's own reason.
CLAUSES = {
    "NOT_ACTIVE": lambda f: f"its status is '{_values(f)[0]}'",
    "YOUNG_COMPANY": lambda f: "the " + _lower(f["reason"]),
    "OVERDUE_FILINGS": lambda f: "its " + _lower(f["reason"]),
    "ADDRESS_ISSUE": _address,
    "RECENT_NAME_CHANGE": lambda f: f"it changed its name on {_values(f)[0]}",
    "INSOLVENCY_HISTORY": _insolvency,
    "REGULATED_SIC": lambda f: "it lists a financial services activity",
    "HIGH_RISK_ACTIVITY": lambda f: "it lists a higher-risk activity "
                                    f"({join([v['description'] for v in _values(f)])})",
    "CASH_INTENSIVE_ACTIVITY": lambda f: "it lists a cash-intensive activity "
                                         f"({join([v['description'] for v in _values(f)])})",
    "NO_PSC_UNEXPLAINED": _no_psc,
    "NON_UK_PSC": _registered_in,
    "HIGH_RISK_JURISDICTION_PSC": _registered_in,
    "UK_PSC_NO_NUMBER": lambda f: _owners(
        f, "a UK owner has", "{} UK owners have") + " no usable company number",
    "JURISDICTION_UNCLEAR": lambda f: _owners(
        f, "an owner has", "{} owners have") + " an unclear place of registration",
    "PSC_NAME_MISMATCH": lambda f: _owners(
        f, "an owner's name does not match its company number",
        "the names of {} owners do not match their company numbers"),
    "OWNER_NOT_FOUND": lambda f: _owners(
        f, "an owner's company number was", "the company numbers of {} owners were") + " not found",
    "PARENT_NOT_ACTIVE": _parent,
    "CIRCULAR_OWNERSHIP": lambda f: "its ownership chain contains a loop" + (
        ", although a real owner was still found" if f["severity"] == "low" else ""),
    "NOMINEE_DIRECTOR_PATTERN": _nominee,
    "SANCTIONS_MATCH": _sanctions_match,
    "SANCTIONS_POSSIBLE_MATCH": lambda f: _owners(
        f, "there is a possible match", "there are {} possible matches")
        + " on the UK Sanctions List, which a person must confirm",
    "RAPID_CHANGES": lambda f: f"it had {len(f['evidence'])} significant changes "
                               f"between {_values(f)[0]['date']} and {_values(f)[-1]['date']}",
    "MANY_DIRECTORSHIPS": _many_directorships,
    "MANY_NEW_APPOINTMENTS": _many_new,
    "CORPORATE_DIRECTOR": lambda f: _owners(
        f, "an officer is a company", "{} officers are companies"),
    "ALL_DIRECTORS_OVERSEAS": lambda f: f"all its {_directors(f)} live outside the UK",
    "OWNER_LIVES_OVERSEAS": _registered_in,
    "IDV_INCOMPLETE": _idv,
    "DIRECTOR_LIVES_HIGH_RISK": _director_high_risk,
    "DIRECTOR_DISQUALIFIED": lambda f: _owners(
        f, "a director or owner is a possible match", "{} directors or owners are possible matches")
        + f" for a currently disqualified director ({_disqualified_basis(f)}), "
        "which a person must confirm",
    "DIRECTOR_PREVIOUSLY_DISQUALIFIED": lambda f: _owners(
        f, "a director or owner is a possible match", "{} directors or owners are possible matches")
        + f" for a director whose disqualification has ended ({_disqualified_basis(f)})",
}


def clause(flag: dict) -> str:
    template = CLAUSES.get(flag["code"])
    return template(flag) if template else _lower(flag["reason"])


def positive_factors(company: dict, ownership: dict, officers: list[dict], limits: dict) -> list[str]:
    """Facts that lower concern. Each one is stated only if the data supports it."""
    factors = []
    age = company["age_months"]
    if age is not None and age >= limits["positive_age_months"]:
        factors.append(f"the company is {age // 12} years old")

    filings = (company["accounts"], company["confirmation_statement"])
    if all(f["next_due"] and not f["overdue"] for f in filings):
        factors.append("its filings are up to date")

    ends = {node["end"] for node in walk(ownership) if node["end"]}
    if ends == {"exemption"}:
        factors.append("its ownership ends at a listed company")
    elif ends == {"person"}:
        factors.append("its ownership ends at named individuals")
    elif ends == {"exemption", "person"}:
        factors.append("its ownership ends at listed companies and named individuals")

    directors = [o for o in officers if o["identity_verification"] != "not_provided"]
    if directors and all(o["identity_verification"] == "complete" for o in directors):
        factors.append("identity verification is complete for every officer it is recorded for")
    return factors


def explain(level: str, flags: list[dict], positives: list[str]) -> str:
    ordered = top_flags(flags)
    if not ordered:
        if not positives:
            return f"{level} risk: no points of concern were found."
        return f"{level} risk: {join(positives[:MAX_FACTORS])}."

    parts = [clause(f) for f in ordered[:MAX_FACTORS]]
    if level == "Low":
        lead = "the only point to note is that " if len(ordered) == 1 else "points to note are that "
    else:
        lead = ""
    text = f"{level} risk: {lead}{join(parts)}."
    more = len(ordered) - len(parts)
    if more:
        text += f" {more} other {'flag also applies' if more == 1 else 'flags also apply'}."
    return text


def assess(flags: list[dict], company: dict, ownership: dict, officers: list[dict],
           limits: dict | None = None) -> dict:
    limits = limits or load_thresholds()["risk"]
    score = score_flags(flags, limits)
    level = risk_level(score, flags, limits)
    positives = positive_factors(company, ownership, officers, limits)
    return {
        "level": level,
        "score": score,
        "explanation": explain(level, flags, positives),
        "top_factors": [
            {key: f[key] for key in ("code", "severity", "points", "reason")}
            for f in top_flags(flags)[:MAX_FACTORS]
        ],
        "positive_factors": positives,
    }
