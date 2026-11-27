"""Screening against the UK Sanctions List (FCDO), the only official UK list since
28 January 2026.

`python3 main.py sanctions update` downloads the official XML file into data/sanctions/
and builds a small index from it. Checks only read the local copy: they never download.

Wording rule: a result is a possible match that a person must confirm. Nothing here says
that anyone "is sanctioned".
"""
import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from functools import lru_cache
from pathlib import Path

import requests
from rapidfuzz import fuzz, process

from kyb.jurisdictions import normalise_text
from kyb.ownership import normalise_number

SOURCE_PAGE = "https://www.gov.uk/government/publications/the-uk-sanctions-list"
SOURCE_URL = "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml"
DEFAULT_DIR = Path(__file__).resolve().parent.parent / "data" / "sanctions"
XML_FILE, INDEX_FILE, META_FILE = "UK-Sanctions-List.xml", "index.json", "meta.json"

TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "doctor", "sir", "dame", "lord", "lady", "prof",
          "professor", "rev", "revd", "haji", "hajji"}
SUFFIXES = {"ltd", "limited", "plc", "llp", "lp", "llc", "inc", "incorporated", "the"}
SUFFIX_PHRASES = ("public limited company", "limited liability partnership",
                  "limited liability company", "private limited company")
UK_NUMBER_CONTEXT = re.compile(r"\b(uk|united kingdom|companies house|company house|"
                               r"company (no|number)|registered company number)\b", re.I)


def sanctions_dir() -> Path:
    return Path(os.getenv("KYB_SANCTIONS_DIR") or DEFAULT_DIR)


# ---------- Names ----------

def normalise_name(value, person: bool) -> str:
    """Lower case, no accents or punctuation, without titles (people) or legal suffixes
    (companies). Word order is handled by the scorer."""
    text = normalise_text(value)
    if not person:
        for phrase in SUFFIX_PHRASES:
            text = re.sub(rf"\b{phrase}\b", " ", text)
    drop = TITLES if person else SUFFIXES
    return " ".join(word for word in text.split() if word not in drop)


def companies_house_name(name) -> str:
    """'SMITH, John Paul' or 'SMITH, John Paul, Mr' (Companies House officers) ->
    'John Paul SMITH'. A title after the second comma is dropped."""
    parts = [p.strip() for p in str(name or "").split(",")]
    if len(parts) < 2:
        return str(name or "")
    return f"{parts[1]} {parts[0]}".strip()


# ---------- Building the index from the official XML ----------

def _text(element, path):
    found = element.find(path)
    return found.text.strip() if found is not None and found.text and found.text.strip() else None


def _texts(element, path):
    return [x.text.strip() for x in element.findall(path) if x.text and x.text.strip()]


def _dob(value: str):
    """'dd/mm/1961' -> [1961, None]; '05/03/1970' -> [1970, 3]; '19yy' parts -> None."""
    match = re.fullmatch(r"(?:(?:dd|\d\d)/(mm|\d\d)/)?(\d{4})", value.strip())
    if not match:
        return None
    month = None if match[1] in (None, "mm") else int(match[1])
    return [int(match[2]), month]


def _uk_numbers(designation) -> list[str]:
    """UK company numbers, only where the record refers to the UK."""
    texts = _texts(designation, ".//BusinessRegistrationNumber") + [_text(designation, "OtherInformation") or ""]
    uk_address = "United Kingdom" in _texts(designation, ".//AddressCountry")
    numbers = []
    for text in texts:
        if not (uk_address or UK_NUMBER_CONTEXT.search(text)):
            continue
        if re.search(r"\bIMO\b", text):
            continue  # ship registry numbers (IMO) are not Companies House numbers
        for candidate in re.findall(r"\b([A-Z]{2}\d{6}|\d{6,8})\b", text):
            number = normalise_number(candidate)
            if number and number not in numbers:
                numbers.append(number)
    return numbers


def build_index(xml_path: Path) -> dict:
    root = ET.parse(xml_path).getroot()
    if root.tag != "Designations":
        raise ValueError("not a UK Sanctions List file")
    generated = _text(root, "DateGenerated")
    entries = []
    for d in root.findall("Designation"):
        kind = _text(d, "IndividualEntityShip")
        if kind not in ("Individual", "Entity"):
            continue  # ships are matched by IMO number, not by company names
        person = kind == "Individual"
        names = []
        for n in d.findall("Names/Name"):
            parts = [_text(n, f"Name{i}") for i in range(1, 7)]
            display = " ".join(p for p in parts if p)
            if not display:
                continue
            strength = (_text(n, "AliasStrength") or "").lower()
            names.append({
                "name": display, "norm": normalise_name(display, person),
                "type": (_text(n, "NameType") or "").lower(),
                "low_quality": strength.startswith("low"),
            })
        entries.append({
            "id": _text(d, "UniqueID"), "kind": "person" if person else "entity",
            "regime": _text(d, "RegimeName"), "designated_on": _text(d, "DateDesignated"),
            "names": [n for n in names if n["norm"]],
            "dobs": [x for x in (_dob(v) for v in _texts(d, ".//DOB")) if x],
            "nationalities": _texts(d, ".//Nationality"),
            "uk_numbers": [] if person else _uk_numbers(d),
        })
    published = datetime.strptime(generated, "%d/%m/%Y").date().isoformat() if generated else None
    return {"published_on": published, "entries": entries}


def update(directory: Path | None = None, url: str = SOURCE_URL, get=requests.get) -> dict:
    """Download the list, check it, and replace the local copy only if it is valid."""
    directory = Path(directory or sanctions_dir())
    directory.mkdir(parents=True, exist_ok=True)
    response = get(url, timeout=120, headers={"User-Agent": "KYB-checker"})
    response.raise_for_status()
    tmp = directory / (XML_FILE + ".tmp")
    tmp.write_bytes(response.content)
    try:
        index = build_index(tmp)
    except (ET.ParseError, ValueError) as e:
        tmp.unlink()
        raise RuntimeError(f"The downloaded file is not a valid UK Sanctions List: {e}") from e
    if len(index["entries"]) < 100:
        tmp.unlink()
        raise RuntimeError("The downloaded UK Sanctions List looks incomplete; the old copy was kept")
    meta = {
        "published_on": index["published_on"],
        "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": url, "designations": len(index["entries"]),
        "last_modified": response.headers.get("Last-Modified"),
    }
    (directory / INDEX_FILE).write_text(json.dumps(index), encoding="utf-8")
    (directory / META_FILE).write_text(json.dumps(meta, indent=2), encoding="utf-8")
    tmp.replace(directory / XML_FILE)
    load_list.cache_clear()
    return meta


def list_status(directory: Path | None = None, today: date | None = None) -> dict:
    """The local list's dates, without loading the list itself."""
    meta_path = Path(directory or sanctions_dir()) / META_FILE
    if not meta_path.exists():
        return {"available": False, "published_on": None, "age_days": None, "downloaded_at": None}
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    published = meta.get("published_on")
    age = ((today or date.today()) - date.fromisoformat(published)).days if published else None
    return {"available": True, "published_on": published, "age_days": age,
            "downloaded_at": meta.get("downloaded_at")}


@lru_cache(maxsize=2)
def load_list(directory: str) -> dict | None:
    """The local index and its metadata, or None if there is no local copy."""
    path = Path(directory)
    if not (path / INDEX_FILE).exists() or not (path / META_FILE).exists():
        return None
    index = json.loads((path / INDEX_FILE).read_text(encoding="utf-8"))
    meta = json.loads((path / META_FILE).read_text(encoding="utf-8"))
    by_kind = {"person": [], "entity": []}
    for entry in index["entries"]:
        for name in entry["names"]:
            by_kind[entry["kind"]].append((name["norm"], entry, name))
    no_spaces = {kind: [c[0].replace(" ", "") for c in names] for kind, names in by_kind.items()}
    return {"meta": meta, "by_kind": by_kind, "no_spaces": no_spaces,
            "by_number": {n: e for e in index["entries"] for n in e["uk_numbers"]}}


# ---------- Matching ----------

def compare_dob(subject_dob: dict | None, list_dobs: list) -> str:
    """'match' (month and year agree), 'year_only' (only the year can be compared and it
    agrees), 'mismatch' (dates given on both sides and none agree) or 'not_available'."""
    if not subject_dob or not subject_dob.get("year") or not list_dobs:
        return "not_available"
    year, month = subject_dob["year"], subject_dob.get("month")
    result = "mismatch"
    for list_year, list_month in list_dobs:
        if list_year != year:
            continue
        if month and list_month:
            if list_month == month:
                return "match"
        else:
            result = "year_only"
    return result


def _case(subject: dict, entry: dict, list_name: str, score, dob: str, how: str) -> dict:
    return {
        "who": subject["role"], "subject_name": subject["name"], "list_name": list_name,
        "list_entry_id": entry["id"], "regime": entry["regime"],
        "designated_on": entry["designated_on"], "similarity": score, "dob_comparison": dob,
        "matched_on": how,
    }


def _similar(query: str, data: dict, kind: str, cutoff: float):
    """Names at least `cutoff` similar. Two scores, and the higher one counts:
    word order does not matter ("Petrov Ivan"), and neither do spaces ("North Wind")."""
    names = data["by_kind"][kind]
    found = process.extract(query, [c[0] for c in names], scorer=fuzz.token_sort_ratio,
                            score_cutoff=cutoff, limit=None)
    found += process.extract(query.replace(" ", ""), data["no_spaces"][kind], scorer=fuzz.ratio,
                             score_cutoff=cutoff, limit=None)
    return found


def screen_subject(subject: dict, data: dict, limits: dict) -> list[tuple[str, dict]]:
    """Return [(result, case)] for one name. Result is "match" or "possible"."""
    results = []
    number = normalise_number(subject.get("company_number"))
    entry = data["by_number"].get(number) if number else None
    if entry:
        results.append(("match", _case(subject, entry, entry["names"][0]["name"] if entry["names"] else None,
                                        100, "not_applicable", "company_number")))

    person = subject["kind"] == "person"
    query = normalise_name(subject["name"], person)
    if not query:
        return results
    candidates = data["by_kind"]["person" if person else "entity"]
    best: dict[str, tuple] = {}  # one result per list entry: the best-scoring alias
    for _, score, i in _similar(query, data, "person" if person else "entity", limits["possible_score"]):
        _, entry, name = candidates[i]
        if entry["id"] not in best or score > best[entry["id"]][0]:
            best[entry["id"]] = (score, entry, name)
    for score, entry, name in best.values():
        if any(case["list_entry_id"] == entry["id"] for _, case in results):
            continue
        # Very short names ("E. S. Co.", "Base") are noisy: they count only when exactly
        # equal, and then only as a possible match
        short = min(len(query.replace(" ", "")), len(name["norm"].replace(" ", ""))) <= limits["short_name_length"]
        if short and score < 100:
            continue
        strong = score >= limits["strong_score"] and not name["low_quality"] and not short
        if person:
            dob = compare_dob(subject.get("dob"), entry["dobs"])
            if dob == "mismatch":
                continue  # a clear date-of-birth mismatch is not a match
            result = "match" if strong and dob == "match" else "possible"
        else:
            dob = "not_applicable"
            result = "match" if strong else "possible"
        results.append((result, _case(subject, entry, name["name"], round(score), dob, "name")))
    return results


def screen(subjects: list[dict], limits: dict, today: date, directory: Path | None = None) -> dict:
    """Screen all names. Returns the report section and the flags."""
    from kyb import rules

    data = load_list(str(Path(directory or sanctions_dir())))
    if data is None:
        return {"checked": False, "names_checked": 0, "subjects": [], "list_published_on": None,
                "downloaded_at": None, "matches": [], "flags": [],
                "summary": "Sanctions were not checked: there is no local copy of the UK Sanctions "
                           "List. Run `python3 main.py sanctions update`."}
    meta = data["meta"]
    flags, matches = [], []
    for subject in subjects:
        for result, case in screen_subject(subject, data, limits):
            matches.append({"result": result, **case})
            rules.add_flag(flags, rules.sanctions_flag(result, case))
    published = meta["published_on"]
    age = (today - date.fromisoformat(published)).days if published else None
    count = len(subjects)
    if matches:
        # One list entry can match on several things (number, name, previous name): count entries
        entries = len({m["list_entry_id"] for m in matches})
        summary = (f"{entries} possible {'match' if entries == 1 else 'matches'} among "
                   f"{count} names checked against the UK Sanctions List published on {published}; "
                   "a person must confirm each one.")
    else:
        summary = (f"No matches among {count} names checked against the UK Sanctions List "
                   f"published on {published}.")
    # Which names were checked, without dates of birth or numbers
    checked = [{"role": s["role"], "name": s["name"], "kind": s["kind"]} for s in subjects]
    return {"checked": True, "names_checked": count, "subjects": checked, "list_published_on": published,
            "list_age_days": age, "stale": age is not None and age > limits["max_list_age_days"],
            "downloaded_at": meta["downloaded_at"], "matches": matches, "flags": flags,
            "summary": summary}
