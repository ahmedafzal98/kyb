"""What the company does, in plain English, from its own filing at Companies House.

Deterministic, and only from the company profile already fetched: SIC codes, company type,
date of creation, status, the registered office's locality and previous names. No API calls,
no guessing from the company name. Not a risk flag: it never changes the score.
"""
from datetime import date

from kyb import sic
from kyb.profile import parse_date, section, within_months

MAX_CODES = 4
PREVIOUS_NAME_YEARS = 5
DORMANT = "99999"
SOURCE_NOTE = "As described by the company to Companies House. Companies House does not check this."

# Sector labels from the SIC 2007 section. G is split by division: motor trade, wholesale, retail.
SECTORS = {
    "A": "Farming, forestry and fishing", "B": "Mining and quarrying", "C": "Manufacturing", "D": "Energy",
    "E": "Water and waste", "F": "Construction", "H": "Transport and storage", "I": "Hotels and food",
    "J": "Media, telecoms and IT", "K": "Finance and insurance", "L": "Property", "M": "Professional services",
    "N": "Business support services", "O": "Public administration", "P": "Education",
    "Q": "Health and social care", "R": "Arts and leisure", "S": "Other services", "T": "Households",
    "U": "International organisations",
}
SECTOR_G = {"45": "Motor trade", "46": "Wholesale", "47": "Retail"}
# Companies House's own codes, filed under divisions that would give the wrong sector
SECTOR_CODES = {DORMANT: "Dormant", "74990": "Not trading", "98000": "Property"}

# Company types as a noun after "A" or "An"; anything else is "company"
TYPE_NOUNS = {
    "ltd": "private company", "private-limited-shares-section-30-exemption": "private company",
    "plc": "public company", "old-public-company": "public company",
    "llp": "limited liability partnership", "limited-partnership": "limited partnership",
    "private-limited-guarant-nsc": "company limited by guarantee",
    "private-limited-guarant-nsc-limited-exemption": "company limited by guarantee",
    "private-unlimited": "private unlimited company", "private-unlimited-nsc": "private unlimited company",
    "charitable-incorporated-organisation": "charitable incorporated organisation",
    "scottish-charitable-incorporated-organisation": "charitable incorporated organisation",
    "registered-society-non-jurisdictional": "registered society",
    "industrial-and-provident-society": "industrial and provident society",
    "uk-establishment": "UK branch of an overseas company",
    "registered-overseas-entity": "registered overseas entity",
    "oversea-company": "overseas company",
}
ACTIVE = ("active", "open", "registered")
STATUS_WORDS = {
    "dissolved": "dissolved", "liquidation": "in liquidation", "administration": "in administration",
    "receivership": "in receivership", "voluntary-arrangement": "in a voluntary arrangement",
    "insolvency-proceedings": "in insolvency proceedings", "converted-closed": "converted or closed",
    "closed": "closed", "removed": "removed from the register",
}
SMALL_WORDS = {"on", "upon", "under", "in", "by", "the", "of", "and", "le", "en", "next", "super", "cum"}
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
          "October", "November", "December")


def place_name(text: str) -> str:
    """'WELWYN GARDEN CITY' -> 'Welwyn Garden City', 'STOKE-ON-TRENT' -> 'Stoke-on-Trent',
    'Newcastle Upon Tyne' -> 'Newcastle upon Tyne'. Other mixed-case words are kept as written."""
    text = " ".join(text.split())
    upper = text.isupper()

    def part(p: str, first: bool) -> str:
        if not first and p.lower() in SMALL_WORDS:
            return p.lower()
        return p.capitalize() if upper else p

    def word(w: str, first: bool) -> str:
        return "-".join(part(p, first and i == 0) for i, p in enumerate(w.split("-")))
    return " ".join(word(w, i == 0) for i, w in enumerate(text.split(" ")))


def sector_for(code: str | None) -> str | None:
    if not code:
        return None
    if code in SECTOR_CODES:
        return SECTOR_CODES[code]
    letter = sic.section_of(code)
    if letter == "G":
        return SECTOR_G.get(code[:2])
    return SECTORS.get(letter) if letter else None


def activity_sentence(code: str | None) -> str:
    if code is None:
        return "It hasn't given a business activity."
    if code == DORMANT:
        return "It says it is dormant: not trading."
    phrase = sic.plain(code)
    if phrase and sic.is_vague(code):
        return (f"It describes its work only in very general terms (“{phrase}”), "
                "so this doesn't tell you much about what it actually does.")
    if phrase:
        return f"{phrase}."
    if sic.is_sic_2003(code):
        return f"It uses an older (2003) business code: “{sic.official(code)}”."
    return f"It gave a business code we do not recognise ({code})."


def company_sentence(profile: dict) -> str:
    """'A public company since 1947, with its registered office in Welwyn Garden City.'"""
    noun = TYPE_NOUNS.get(profile.get("type") or "", "company")
    article = "An" if noun[0] in "aeiou" else "A"
    created = parse_date(profile.get("date_of_creation"))
    status = profile.get("company_status") or ""
    text = f"{article} {noun}"
    if status in ACTIVE or not status:
        if created:
            text += f" since {created.year}"
    else:
        if created:
            text += f" set up in {created.year}"
        text += f", now {STATUS_WORDS.get(status, status.replace('-', ' '))}"
    locality = section(profile, "registered_office_address").get("locality")
    if isinstance(locality, str) and locality.strip():
        text += f", with its registered office in {place_name(locality)}"
    return text + "."


def recent_previous_name(profile: dict, today: date) -> dict | None:
    """The most recent previous name, if the company changed it in the last five years."""
    names = [(parse_date(n.get("ceased_on")), n.get("name")) for n in profile.get("previous_company_names") or []
             if isinstance(n, dict)]
    names = [(ceased, name) for ceased, name in names if ceased and name and ceased <= today]
    if not names:
        return None
    ceased, name = max(names)
    if not within_months(ceased, today, PREVIOUS_NAME_YEARS * 12):
        return None
    return {"name": name, "until": ceased.isoformat()}


def describe_business(profile: dict, today: date) -> dict:
    """What the company says it does. `today` only decides which previous names are recent."""
    codes = sic.company_codes(profile)
    main = codes[0] if codes else None
    previous = recent_previous_name(profile, today)
    sentence = f"{activity_sentence(main)} {company_sentence(profile)}"
    if previous:
        until = parse_date(previous["until"])
        sentence += f" Previously called {previous['name']} until {MONTHS[until.month - 1]} {until.year}."
    return {
        "sentence": sentence,
        "sector": sector_for(main),
        "sic": [{"code": c, "official": sic.official(c), "plain": sic.plain(c)} for c in codes[:MAX_CODES]],
        "vague": bool(main and sic.is_vague(main)),
        "dormant": main == DORMANT,
        "previous_name": previous,
        "source_note": SOURCE_NOTE,
    }
