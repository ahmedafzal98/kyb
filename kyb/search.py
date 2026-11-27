"""Ranks Companies House search results for people typing a name.

Companies House search is loose: for a short query such as "tes" it returns names that do
not contain the query at all (matched on other data), roughly in alphabetical order, so
the real matches can be last. This puts them first, without dropping anything:

  0. the company number is the query
  1. the name starts with the query ("TESCO STORES" for "tes")
  2. a word in the name starts with the query ("ONE STOP TESCO" for "tesco")
  3. the name contains the query elsewhere ("PROTESTANT ..." for "tes")
  4. the rest, in Companies House's order

Within each group, active companies come first, then other statuses, then dissolved or
closed ones. Otherwise Companies House's order is kept.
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
    if q in title or q.replace(" ", "") in title.replace(" ", ""):
        return 3
    return 4


def status_group(status) -> int:
    if status == "active":
        return 0
    return 2 if status in ENDED else 1


def rank_results(query: str, items: list[dict]) -> list[dict]:
    """Companies House search items, best matches first (a stable sort)."""
    def key(pair):
        position, item = pair
        return (match_group(query, item.get("title"), item.get("company_number")),
                status_group(item.get("company_status")), position)
    return [item for _, item in sorted(enumerate(items), key=key)]
