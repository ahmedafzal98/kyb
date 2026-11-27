"""Follows ownership from a company up to its ultimate owners, as a tree.

Uses the API client passed in. The client caches responses, so a company that
appears in several branches is only fetched once.
"""
import re

from rapidfuzz import fuzz

from kyb import rules
from kyb.jurisdictions import classify, is_high_risk, is_state_owner, normalise_text, residence
from kyb.profile import section

MAX_DEPTH = 5
NEAR_MATCH_SCORE = 90

# Legal endings ignored when comparing names
NAME_ENDINGS = re.compile(
    r"\b(public limited company|limited liability partnership|limited|ltd|plc|p l c|llp|l l p)\b"
)


def is_active(record: dict) -> bool:
    return not record.get("ceased") and not record.get("ceased_on")


def active_exemptions(data: dict | None) -> list[dict]:
    """Return only exemptions currently in force (those without an exempt_to date)."""
    if not data:
        return []
    result = []
    for key, exemption in data.get("exemptions", {}).items():
        for item in exemption.get("items", []):
            if not item.get("exempt_to"):
                result.append(
                    {"type": exemption.get("exemption_type", key), "since": item.get("exempt_from")}
                )
    return result


def normalise_number(value) -> str | None:
    """Return a Companies House number (8 digits, or 2 letters + 6 digits), or None."""
    text = re.sub(r"[\s.\-]", "", str(value or "")).upper()
    if re.fullmatch(r"[0-9]{1,8}", text) and int(text):
        return text.zfill(8)
    match = re.fullmatch(r"([A-Z]{2})([0-9]{1,6})", text)
    if match:
        return match[1] + match[2].zfill(6)
    return None


def simplify_name(name) -> str:
    """Normalised words without legal endings and 'the'."""
    text = NAME_ENDINGS.sub(" ", normalise_text(name))
    return " ".join(word for word in text.split() if word != "the")


def compare_names(filed_name, company: dict) -> tuple[str, int]:
    """Compare the name filed for an owner with the company that has that number.

    Returns ("exact" | "near" | "none", similarity 0-100). Former names count: the owner
    may have been renamed after the filing.
    """
    filed = simplify_name(filed_name)
    names = [company.get("company_name")]
    names += [n.get("name") for n in company.get("previous_company_names") or []]
    near, best = False, 0.0
    for name in (simplify_name(n) for n in names if n):
        if filed.replace(" ", "") == name.replace(" ", ""):
            return "exact", 100
        if not filed or not name:
            continue
        score = fuzz.token_sort_ratio(filed, name)
        # Whole words only, so a short name does not match inside a longer word
        contains = f" {filed} " in f" {name} " or f" {name} " in f" {filed} "
        near = near or contains or score >= NEAR_MATCH_SCORE
        best = max(best, score)
    return ("near" if near else "none"), int(best)


def make_node(name, number=None, status=None, depth=0, control=(), end=None, detail=None) -> dict:
    """`end` says how the branch ends; it is None if the node has children."""
    return {
        "company_number": number,
        "company_name": name,
        "status": status,
        "depth": depth,
        "control": list(control or []),
        "end": end,
        "detail": detail,
        "children": [],
    }


class OwnershipTree:
    """Builds the tree in `root` and collects flags in `flags`."""

    def __init__(self, client, number: str):
        self.client = client
        self.flags: list[dict] = []
        self.root = self._company(number, number, depth=0, control=(), path=(), parent=None)
        self._grade_circular()

    def _grade_circular(self) -> None:
        """A loop is serious only if no branch reaches a person or a listed company."""
        if any(node["end"] in ("person", "exemption") for node in walk(self.root)):
            self.flags = [
                rules.circular_ownership_with_owner_found(f) if f["code"] == "CIRCULAR_OWNERSHIP"
                else f
                for f in self.flags
            ]

    def _flag(self, flag: dict) -> None:
        rules.add_flag(self.flags, flag)

    def _company(self, number, filed_name, depth, control, path, parent) -> dict:
        node = make_node(filed_name, number, None, depth, control)
        company = self.client.get_company(number)
        if not company:
            node["end"], node["detail"] = "not_found", "number not found at Companies House"
            self._flag(rules.owner_not_found(parent, node))
            return node

        match, score = compare_names(filed_name, company) if parent and filed_name else ("exact", 100)
        if match == "near":
            self._flag(rules.psc_name_near_match(parent, node, company.get("company_name"), score))
        if match == "none":
            node["end"] = "number_mismatch"
            node["detail"] = f"number belongs to {company.get('company_name')}"
            self._flag(rules.psc_name_mismatch(parent, node, company.get("company_name")))
            return node

        node["company_number"] = company.get("company_number") or number
        node["company_name"] = company.get("company_name") or filed_name
        node["status"] = company.get("company_status")

        if number in path or node["company_number"] in path:
            node["end"], node["detail"] = "circular", "already appears in this chain"
            self._flag(rules.circular_ownership(parent, node))
            return node
        if parent and node["status"] and node["status"] not in rules.OK_STATUSES:
            self._flag(rules.parent_not_active(node))
        if depth >= MAX_DEPTH:
            node["end"], node["detail"] = "depth_limit", f"stopped at depth {MAX_DEPTH}"
            self._flag(rules.ownership_depth_limit(node))
            return node

        path = (*path, number, node["company_number"])
        pscs = [p for p in self.client.get_pscs(number) if is_active(p)]
        if pscs:
            node["children"] = [self._psc(p, node, path) for p in pscs]
        else:
            self._end_without_psc(number, node, company.get("type"))
        return node

    def _psc(self, psc: dict, parent: dict, path: tuple) -> dict:
        kind = psc.get("kind") or "unknown kind"
        depth, control = parent["depth"] + 1, psc.get("natures_of_control")
        leaf = make_node(psc.get("name"), None, None, depth, control)

        # Kinds end in "-person-with-significant-control" or "-beneficial-owner"
        if kind.startswith("individual-"):
            leaf["end"] = "person"
            self._residence(psc, parent, leaf)
        elif kind.startswith("corporate-entity-"):
            identification = section(psc, "identification")
            if is_state_owner(psc.get("name"), identification.get("legal_form"), legal_person=False):
                leaf["state_owner"] = True
                self._flag(rules.state_owner(parent, leaf, identification.get("legal_form")))
            jurisdiction, place = classify(identification)
            number = normalise_number(identification.get("registration_number"))
            if jurisdiction == "uk" and number:
                return self._company(number, psc.get("name"), depth, control, path, parent)
            if jurisdiction == "uk":
                leaf["end"], leaf["detail"] = "uk_no_number", "no usable UK company number"
                self._flag(rules.uk_psc_no_number(parent, leaf, identification))
            elif jurisdiction == "unclear":
                leaf["end"], leaf["detail"] = "jurisdiction_unclear", "place of registration unclear"
                self._flag(rules.jurisdiction_unclear(parent, leaf, identification))
            elif jurisdiction == "high_risk":
                leaf["end"], leaf["detail"] = "high_risk_jurisdiction", place
                self._flag(rules.high_risk_jurisdiction_psc(parent, leaf, identification, place))
            else:
                filed = identification.get("country_registered")
                leaf["end"] = "non_uk"
                leaf["detail"] = place if not filed or place.lower() in filed.lower() \
                    else f"{filed}, {place}"
                self._flag(rules.non_uk_psc(parent, leaf, identification, place))
        elif kind.startswith("legal-person-"):
            leaf["end"] = "legal_person"
            self._legal_person(psc, parent, leaf)
        elif kind.startswith("super-secure-"):
            leaf["end"], leaf["company_name"] = "protected", psc.get("name") or "Details protected"
        else:
            leaf["end"], leaf["detail"] = "other", kind
        return leaf

    def _residence(self, psc: dict, parent: dict, leaf: dict) -> None:
        """An individual owner: only the country of residence counts, never nationality.
        A missing or unknown country raises nothing."""
        country = psc.get("country_of_residence")
        place = residence(country)
        if not place:
            return
        leaf["detail"] = f"lives in {place}"
        if is_high_risk(place):
            self._flag(rules.owner_lives_high_risk(parent, leaf, country, place))
        else:
            self._flag(rules.owner_lives_overseas(parent, leaf, country, place))

    def _legal_person(self, psc: dict, parent: dict, leaf: dict) -> None:
        """A legal person (such as a government or a body set up by law) has no company
        number to follow. Its identification gives a legal form and the law that governs
        it; the country of its address is used only if that law names no country. The
        name alone is never used to find a country."""
        identification = section(psc, "identification")
        legal_form = identification.get("legal_form")
        if is_state_owner(psc.get("name"), legal_form, legal_person=True):
            leaf["state_owner"] = True
            self._flag(rules.state_owner(parent, leaf, legal_form))
        jurisdiction, place = classify({"legal_authority": identification.get("legal_authority")})
        extra = {}
        if jurisdiction == "unclear":
            country = section(psc, "address").get("country")
            jurisdiction, place = classify({"country_registered": country})
            extra = {"address_country": country} if jurisdiction != "unclear" else {}
        leaf["jurisdiction"] = jurisdiction
        if jurisdiction == "uk":
            return
        if jurisdiction == "unclear":
            leaf["detail"] = "country not given"
            self._flag(rules.jurisdiction_unclear(parent, leaf, identification, "legal_person"))
            return
        leaf["detail"] = place
        make = rules.high_risk_jurisdiction_psc if jurisdiction == "high_risk" else rules.non_uk_psc
        self._flag(make(parent, leaf, identification, place, "legal_person", **extra))

    def _end_without_psc(self, number: str, node: dict, company_type: str | None = None) -> None:
        exemptions = active_exemptions(self.client.get_exemptions(number))
        if exemptions:
            node["end"], node["detail"] = "exemption", ", ".join(e["type"] for e in exemptions)
            return
        statements = [s for s in self.client.get_psc_statements(number) if is_active(s)]
        if statements:
            node["end"] = "statement"
            node["detail"] = ", ".join(str(s.get("statement")) for s in statements)
            return
        node["end"] = "unexplained"
        node["detail"] = "no PSC, statement or exemption"
        self._flag(rules.no_psc_unexplained(node, company_type))


END_TEXT = {
    # end: (one, several)
    "person": ("an individual owner", "{} individual owners"),
    "non_uk": ("a non-UK company", "{} non-UK companies"),
    "high_risk_jurisdiction": ("a company in a high-risk jurisdiction",
                               "{} companies in high-risk jurisdictions"),
    "uk_no_number": ("a UK owner without a company number",
                     "{} UK owners without a company number"),
    "jurisdiction_unclear": ("an owner with an unclear place of registration",
                             "{} owners with an unclear place of registration"),
    "number_mismatch": ("an owner whose name and number do not match",
                        "{} owners whose names and numbers do not match"),
    "exemption": ("a listed company (PSC exemption)", "{} listed companies (PSC exemption)"),
    "statement": ("a PSC statement", "{} PSC statements"),
    "legal_person": ("a legal person", "{} legal persons"),
    "protected": ("an owner with protected details", "{} owners with protected details"),
    "depth_limit": ("the depth limit", "the depth limit in {} branches"),
    "circular": ("circular ownership", "circular ownership in {} branches"),
    "unexplained": ("a company with unexplained ownership",
                    "{} companies with unexplained ownership"),
    "not_found": ("a company that was not found", "{} companies that were not found"),
    "other": ("another kind of owner", "{} owners of another kind"),
}


def walk(node: dict):
    yield node
    for child in node["children"]:
        yield from walk(child)


def company_numbers(root: dict) -> set[str]:
    """Numbers of the companies confirmed to be in the tree."""
    return {
        n["company_number"] for n in walk(root)
        if n["company_number"] and n["end"] not in ("circular", "not_found", "number_mismatch")
    }


def ownership_summary(root: dict) -> str:
    """One plain-English sentence describing the tree."""
    nodes = list(walk(root))
    uk_companies = company_numbers(root) - {root["company_number"]}
    if uk_companies:
        count = len(uk_companies)
        start = f"Owned through {count} UK {'company' if count == 1 else 'companies'}"
    elif root["children"]:
        start = "Owned directly"
    else:
        start = "No owners above this company"

    # Count each owner once, even if it is reached through several branches
    ends: dict[str, set] = {}
    for n in nodes:
        if n["end"]:
            ends.setdefault(n["end"], set()).add(n["company_number"] or n["company_name"])
    parts = [
        END_TEXT[end][0] if len(owners) == 1 else END_TEXT[end][1].format(len(owners))
        for end, owners in ends.items()
    ]
    return f"{start}; ends at {' and '.join(parts)}."
