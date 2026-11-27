"""Classifies the free-text registration fields of a corporate owner.

The country lists are in data/jurisdictions.json and must be reviewed regularly.
"""
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

CONFIG_FILE = Path(__file__).resolve().parent.parent / "data" / "jurisdictions.json"
UK = "United Kingdom"


def normalise_text(value) -> str:
    """Lower case, without accents or punctuation; '&' becomes 'and'."""
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    text = re.sub(r"['`]", "", text.lower().replace("&", " and "))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


@lru_cache(maxsize=1)
def _config() -> tuple[dict, frozenset, re.Pattern]:
    """Return (term -> jurisdiction name, high-risk names, pattern matching any term)."""
    data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    groups = data["risk_groups"].values()
    terms = {normalise_text(term): UK for term in data["uk_terms"]}
    for countries in [group["countries"] for group in groups] + [data["other_non_uk"]]:
        for name, spellings in countries.items():
            for term in (name, *spellings):
                terms[normalise_text(term)] = name
    high_risk = frozenset(
        name for group in groups if group["high_risk"] for name in group["countries"]
    )
    # Longest first, so "New South Wales" is not read as "Wales"
    ordered = sorted(terms, key=len, reverse=True)
    return terms, high_risk, re.compile(r"\b(" + "|".join(map(re.escape, ordered)) + r")\b")


@lru_cache(maxsize=1)
def list_version() -> dict:
    data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    return {"version": data["version"], "last_reviewed": data["last_reviewed"]}


def find_jurisdictions(value) -> list[str]:
    terms, _, pattern = _config()
    return [terms[match] for match in pattern.findall(normalise_text(value))]


def classify(identification: dict) -> tuple[str, str | None]:
    """Return (class, jurisdiction name).

    Class is "uk", "non_uk", "high_risk" or "unclear". In one field, a non-UK name beats a
    UK term ("Jersey, UK"). The country decides first, except that a UK country is checked
    against the place and the legal authority.
    """
    country, place, law = (
        find_jurisdictions(identification.get(key))
        for key in ("country_registered", "place_registered", "legal_authority")
    )

    def foreign(names: list[str]) -> list[str]:
        return [name for name in names if name != UK]

    def non_uk() -> tuple[str, str]:
        names = foreign(country) + foreign(place) + foreign(law)
        _, high_risk, _ = _config()
        for name in names:
            if name in high_risk:
                return "high_risk", name
        return "non_uk", names[0]

    if foreign(country) or foreign(place):
        return non_uk()
    if foreign(law):
        # A UK place or country with a foreign law contradicts itself, unless only the
        # country is UK: people often give the UK as the country for Crown dependencies
        return ("unclear", None) if place else non_uk()
    if country or place or law:
        return "uk", UK
    return "unclear", None


def is_high_risk(name: str | None) -> bool:
    _, high_risk, _ = _config()
    return name in high_risk


def residence(value) -> str | None:
    """The non-UK country in a person's country of residence, or None (UK or not known).

    A high-risk country wins if several are named. Nationality is never used.
    """
    places = [name for name in find_jurisdictions(value) if name != UK]
    if not places:
        return None
    return next((name for name in places if is_high_risk(name)), places[0])


# Words that clearly say an owner is a state or a government body. Kept narrow on purpose:
# "State of" and "Republic of" count only for legal persons, never for companies.
STATE_WORDS = re.compile(
    r"\b(government|ministry|secretary of state|sovereign wealth|state owned|"
    r"hm treasury|his majestys treasury|her majestys treasury|local authority|municipality)\b")
STATE_WORDS_LEGAL_PERSON = re.compile(r"\b(state of|republic of|kingdom of|the crown|crown estate)\b")


def is_state_owner(name, legal_form, legal_person: bool) -> bool:
    text = f"{normalise_text(name)} | {normalise_text(legal_form)}"
    return bool(STATE_WORDS.search(text) or (legal_person and STATE_WORDS_LEGAL_PERSON.search(text)))
