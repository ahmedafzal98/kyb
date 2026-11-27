"""Ranks Companies House search results for people typing a name.

Companies House search is loose: for a short query such as "tes" it returns names that do
not contain the query at all (matched on other data), roughly in alphabetical order, so
the real matches can be last. This puts them first, without dropping anything:

  0. the company number is the query
  1. the name starts with the query ("TESCO STORES" for "tes")
  2. a word in the name starts with the query ("ONE STOP TESCO" for "tesco")
  3. the name contains the query elsewhere ("PROTESTANT ..." for "tes")
  4. the rest, in Companies House's order

Within each group, a whole-word match ("MELLI BANK" for "melli") comes before a longer word
("MELLIAH"), then active companies come first, then other statuses, then dissolved or
closed ones. Otherwise Companies House's order is kept.

The search box's suggestions use Companies House's alphabetical search, which lists names
from the query onwards (and some just before it), and keep only names that match.
"""
import re

from kyb.ownership import normalise_number

ENDED = ("dissolved", "closed", "converted-closed", "removed")


def simplify(text) -> str:
    """Lower case, letters and digits only, single spaces. "T.E.S. LTD" -> "tes ltd"."""
    text = re.sub(r"[.'’]", "", str(text or "").lower())
    return " ".join(re.sub(r"[^\w]+", " ", text).split())


def match_group(query: str, name, number=None) -> int:
    q = simplify(query)
    if not q:
        return 4
    number_query = normalise_number(query) if re.fullmatch(r"\s*[A-Za-z0-9]{1,8}\s*", query) else None
    if number_query and number and str(number).upper() == number_query:
        return 0
    title = simplify(name)
    if title.startswith(q):
        return 1
    if f" {q}" in f" {title}":
        return 2
    if q in title:
        return 3
    return 4


def whole_word(query: str, name) -> bool:
    return f" {simplify(query)} " in f" {simplify(name)} "


def is_match(query: str, name, number=None) -> bool:
    """The name contains the query (ignoring case and punctuation), or the number is the query."""
    return match_group(query, name, number) <= 3


def status_group(status) -> int:
    if status == "active":
        return 0
    return 2 if status in ENDED else 1


def rank_results(query: str, items: list[dict]) -> list[dict]:
    """Companies House search items, best matches first (a stable sort)."""
    def key(pair):
        position, item = pair
        return (match_group(query, item.get("title"), item.get("company_number")),
                not whole_word(query, item.get("title")),
                status_group(item.get("company_status")), position)
    return [item for _, item in sorted(enumerate(items), key=key)]


def suggestions(query: str, items: list[dict], limit: int = 10) -> list[dict]:
    """Alphabetical search items, in the same shape as search items: only names that match,
    each company once, best first."""
    seen, out = set(), []
    for item in items:
        number = item.get("company_number")
        name = item.get("company_name") or item.get("title")
        if number in seen or not is_match(query, name, number):
            continue
        seen.add(number)
        out.append({"title": name, "company_number": number, "company_status": item.get("company_status"),
                    "date_of_creation": item.get("date_of_creation"), "address_snippet": item.get("address_snippet")})
    return rank_results(query, out)[:limit]
