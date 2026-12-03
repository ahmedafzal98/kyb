"""Tests for UK Sanctions List screening. Small fake list files; no network."""
import json
from datetime import date

import pytest

import main
from kyb import rules, sanctions
from kyb.service import build_report, sanctions_subjects
from kyb.thresholds import load_thresholds

TODAY = date(2026, 11, 27)
LIMITS = load_thresholds()["sanctions"]


def designation(uid, kind, names, dobs=(), numbers=(), country=None, other=None,
                regime="The Russia (Sanctions) (EU Exit) Regulations 2019"):
    """names: [(name6, [name1, ...], name type, alias strength)]"""
    parts = []
    for name6, first, name_type, strength in names:
        given = "".join(f"<Name{i + 1}>{n}</Name{i + 1}>" for i, n in enumerate(first))
        quality = f"<AliasStrength>{strength}</AliasStrength>" if strength else ""
        parts.append(f"<Name>{given}<Name6>{name6}</Name6><NameType>{name_type}</NameType>{quality}</Name>")
    details = ""
    if kind == "Individual":
        details = ("<IndividualDetails><Individual><DOBs>" + "".join(f"<DOB>{d}</DOB>" for d in dobs)
                   + "</DOBs></Individual></IndividualDetails>")
    elif numbers:
        details = ("<EntityDetails><Entity><BusinessRegistrationNumbers>"
                   + "".join(f"<BusinessRegistrationNumber>{n}</BusinessRegistrationNumber>" for n in numbers)
                   + "</BusinessRegistrationNumbers></Entity></EntityDetails>")
    address = f"<Addresses><Address><AddressCountry>{country}</AddressCountry></Address></Addresses>" if country else ""
    other = f"<OtherInformation>{other}</OtherInformation>" if other else ""
    return (f"<Designation><DateDesignated>01/03/2022</DateDesignated><UniqueID>{uid}</UniqueID>"
            f"<Names>{''.join(parts)}</Names><RegimeName>{regime}</RegimeName>"
            f"<IndividualEntityShip>{kind}</IndividualEntityShip>{details}{address}{other}</Designation>")


FAKE_LIST = [
    designation("RUS0001", "Individual", [("PETROV", ["Ivan", "Sergeyevich"], "Primary Name", None),
                                          ("PETROFF", ["Ivan"], "Alias", "Good quality a.k.a"),
                                          ("Vanya", [], "Alias", "Low quality a.k.a")],
                dobs=["14/03/1970"]),
    designation("RUS0002", "Individual", [("SMITH", ["John"], "Primary Name", None)], dobs=["dd/mm/1950"]),
    designation("RUS0003", "Individual", [("NOVAK", ["Anna"], "Primary Name", None)]),
    designation("RUS0004", "Entity", [("NORTHWIND TRADING LIMITED", [], "Primary Name", None),
                                      ("NW Trade", [], "Alias", "Good quality a.k.a")],
                numbers=["UK Company no. 01234567"], country="United Kingdom"),
    designation("RUS0005", "Entity", [("Volga Shipping Company", [], "Primary Name", None)],
                numbers=["7704734000"], country="Russia"),
    designation("IRQ0001", "Entity", [("ORANGE GROVE EXPORTS", [], "Primary Name", None)],
                country="Iraq", other="Registered company number: 02150590 (UK)"),
    designation("IRN0001", "Entity", [("ELECTRO SANAM COMPANY", [], "Primary Name", None),
                                      ("E. S. Co.", [], "Primary name variation", None),
                                      ("Base", [], "Alias", "Good quality a.k.a")]),
    designation("RUS0006", "Entity", [("FROST SHIP MANAGEMENT LLP", [], "Primary Name", None)],
                numbers=["0427410 (IMO Company Number)"], country="India"),
    designation("SHIP001", "Ship", [("SEA STAR", [], "Primary Name", None)]),
]


def write_list(directory, designations=FAKE_LIST, generated="26/11/2026"):
    xml = ('<?xml version="1.0" encoding="utf-8"?><Designations>'
           f"<DateGenerated>{generated}</DateGenerated>{''.join(designations)}</Designations>")
    path = directory / "list.xml"
    path.write_text(xml, encoding="utf-8")
    index = sanctions.build_index(path)
    (directory / sanctions.INDEX_FILE).write_text(json.dumps(index))
    (directory / sanctions.META_FILE).write_text(json.dumps(
        {"published_on": index["published_on"], "downloaded_at": "2026-11-26T12:00:00+00:00"}))
    sanctions.load_list.cache_clear()
    return directory


@pytest.fixture
def listdir(tmp_path):
    return write_list(tmp_path)


def person(name, year=None, month=None, role="a director"):
    return {"role": role, "name": name, "kind": "person",
            "dob": {"year": year, "month": month} if year else None}


def entity(name, number=None, role="the company"):
    return {"role": role, "name": name, "kind": "entity", "company_number": number}


def run(subjects, directory):
    return sanctions.screen(subjects, LIMITS, TODAY, directory)


def codes(result):
    return [f["code"] for f in result["flags"]]


# ---------- Names ----------

@pytest.mark.parametrize("value, person_, expected", [
    ("Mr Ivan PETROV", True, "ivan petrov"), ("Dr. José Núñez", True, "jose nunez"),
    ("Northwind Trading Ltd.", False, "northwind trading"),
    ("NORTHWIND TRADING PUBLIC LIMITED COMPANY", False, "northwind trading"),
    ("The Orange Grove (Exports) L.L.P.", False, "orange grove exports l l p"),
    ("O'Brien & Sons LLP", False, "obrien and sons"),
])
def test_normalise_name(value, person_, expected):
    assert sanctions.normalise_name(value, person_) == expected


def test_companies_house_name_order():
    assert sanctions.companies_house_name("PETROV, Ivan Sergeyevich") == "Ivan Sergeyevich PETROV"
    assert sanctions.companies_house_name("Ivan Petrov") == "Ivan Petrov"
    assert sanctions.companies_house_name("SYED, Taha, Mr.") == "Taha SYED"     # real format with a title


def test_index_reads_names_dobs_numbers_and_skips_ships(listdir):
    index = sanctions.build_index(listdir / "list.xml")
    by_id = {e["id"]: e for e in index["entries"]}
    assert index["published_on"] == "2026-11-26" and "SHIP001" not in by_id
    assert by_id["RUS0001"]["dobs"] == [[1970, 3]] and by_id["RUS0002"]["dobs"] == [[1950, None]]
    assert [n["name"] for n in by_id["RUS0001"]["names"]] == ["Ivan Sergeyevich PETROV", "Ivan PETROFF", "Vanya"]
    assert by_id["RUS0004"]["uk_numbers"] == ["01234567"]
    assert by_id["IRQ0001"]["uk_numbers"] == ["02150590"]      # UK number in the notes
    assert by_id["RUS0005"]["uk_numbers"] == []                 # a Russian number is not a UK number
    assert by_id["RUS0006"]["uk_numbers"] == []                 # an IMO number is not a UK number


# ---------- People ----------

def test_exact_name_and_dob_match_is_a_hard_stop(listdir):
    result = run([person("Ivan Sergeyevich Petrov", 1970, 3)], listdir)
    assert codes(result) == ["SANCTIONS_MATCH"]
    flag = result["flags"][0]
    assert flag["severity"] == "hard_stop"
    case = flag["evidence"][0]["value"]
    assert (case["list_entry_id"], case["dob_comparison"], case["similarity"], case["who"]) == (
        "RUS0001", "match", 100, "a director")
    assert case["regime"].startswith("The Russia")


def test_word_order_and_companies_house_format(listdir):
    name = sanctions.companies_house_name("PETROV, Ivan Sergeyevich")
    assert codes(run([person(name, 1970, 3)], listdir)) == ["SANCTIONS_MATCH"]


def test_alias_match(listdir):
    result = run([person("Mr Ivan Petroff", 1970, 3)], listdir)
    assert codes(result) == ["SANCTIONS_MATCH"]
    assert result["flags"][0]["evidence"][0]["value"]["list_name"] == "Ivan PETROFF"


def test_small_spelling_variation_with_matching_dob_is_strong(listdir):
    result = run([person("Ivan Sergeevich Petrov", 1970, 3)], listdir)     # 97.8% similar
    assert codes(result) == ["SANCTIONS_MATCH"] and result["matches"][0]["similarity"] < 100


def test_spelling_variation_is_a_possible_match(listdir):
    result = run([person("Ivan Sergeich Petrov", 1970, 3)], listdir)       # 93% similar
    assert codes(result) == ["SANCTIONS_POSSIBLE_MATCH"]
    assert LIMITS["possible_score"] <= result["matches"][0]["similarity"] < LIMITS["strong_score"]


def test_dob_mismatch_means_no_match(listdir):
    result = run([person("Ivan Sergeyevich Petrov", 1985, 3)], listdir)
    assert result["flags"] == [] and result["matches"] == []


def test_no_dob_gives_a_possible_match_only(listdir):
    assert codes(run([person("Ivan Sergeyevich Petrov")], listdir)) == ["SANCTIONS_POSSIBLE_MATCH"]
    # and when the list has no date of birth
    result = run([person("Anna Novak", 1980, 1)], listdir)
    assert codes(result) == ["SANCTIONS_POSSIBLE_MATCH"]
    assert "no date of birth to compare" in result["flags"][0]["reason"]


def test_year_only_dob_gives_a_possible_match(listdir):
    result = run([person("John Smith", 1950, 6)], listdir)
    assert codes(result) == ["SANCTIONS_POSSIBLE_MATCH"]
    assert result["matches"][0]["dob_comparison"] == "year_only"


def test_common_name_with_a_different_dob_is_not_a_match(listdir):
    assert run([person("John Smith", 1984, 6)], listdir)["matches"] == []


def test_low_quality_alias_is_never_a_strong_match(listdir):
    assert codes(run([person("Vanya", 1970, 3)], listdir)) == ["SANCTIONS_POSSIBLE_MATCH"]


def test_people_are_not_compared_with_entities(listdir):
    assert run([person("Northwind Trading")], listdir)["matches"] == []


# ---------- Entities ----------

def test_title_and_suffix_removal_entity_match(listdir):
    result = run([entity("Northwind Trading Ltd")], listdir)
    assert codes(result) == ["SANCTIONS_MATCH"]


def test_company_number_match_is_the_strongest_evidence(listdir):
    result = run([entity("A Different Name Limited", "1234567")], listdir)
    assert codes(result) == ["SANCTIONS_MATCH"]
    case = result["flags"][0]["evidence"][0]["value"]
    assert (case["matched_on"], case["list_entry_id"]) == ("company_number", "RUS0004")
    assert result["flags"][0]["reason"].startswith(
        "The UK Sanctions List gives this company's number (entry RUS0004")
    assert "strong possible match" not in result["flags"][0]["reason"].lower()


def test_number_and_name_on_the_same_entry_give_one_result(listdir):
    result = run([entity("Northwind Trading Limited", "01234567")], listdir)
    assert len(result["matches"]) == 1 and result["matches"][0]["matched_on"] == "company_number"


def test_similar_entity_name_is_a_possible_match(listdir):
    assert codes(run([entity("Nortwind Tradeing Ltd")], listdir)) == ["SANCTIONS_POSSIBLE_MATCH"]


def test_spacing_does_not_hide_a_name(listdir):
    assert codes(run([entity("North Wind Trading Limited")], listdir)) == ["SANCTIONS_MATCH"]
    assert codes(run([person("Iv An Petroff", 1970, 3)], listdir)) == ["SANCTIONS_MATCH"]


def test_short_list_names_need_an_exact_match_and_are_never_strong(listdir):
    """Real case: 'E. S. Co.' without spaces is 'esco', 89% similar to 'tesco'."""
    assert run([entity("Tesco PLC")], listdir)["matches"] == []
    assert codes(run([entity("Base Limited")], listdir)) == ["SANCTIONS_POSSIBLE_MATCH"]
    assert codes(run([entity("Electro Sanam Company")], listdir)) == ["SANCTIONS_MATCH"]


def test_short_names_on_our_side_need_an_exact_match(listdir):
    assert run([person("Ivan", 1970, 3)], listdir)["matches"] == []


def test_unrelated_names_do_not_match(listdir):
    result = run([entity("Tesco PLC", "00445790"), person("Jane Example", 1980, 1)], listdir)
    assert result["matches"] == [] and result["flags"] == []
    assert result["summary"] == ("No matches among 2 names checked against the UK Sanctions List "
                                 "published on 2026-11-26.")


def test_several_matches_merge_into_one_flag_per_code(listdir):
    result = run([person("Anna Novak", role="an owner"), person("Ivan Sergeyevich Petrov")], listdir)
    assert codes(result) == ["SANCTIONS_POSSIBLE_MATCH"]
    assert len(result["flags"][0]["evidence"]) == 2 and result["flags"][0]["points"] == 15


def test_wording_never_says_sanctioned(listdir):
    result = run([person("Ivan Sergeyevich Petrov", 1970, 3), entity("Northwind Trading"),
                  person("Anna Novak")], listdir)
    for flag in result["flags"]:
        assert "is sanctioned" not in flag["reason"].lower()
        assert "possible match on the uk sanctions list" in flag["reason"].lower()
        assert flag["reason"].endswith("a person must confirm")


# ---------- The local list ----------

def test_missing_list_means_not_checked(tmp_path):
    result = run([entity("Anything")], tmp_path / "missing")
    assert (result["checked"], result["flags"]) == (False, [])
    assert result["summary"].startswith("Sanctions were not checked")


@pytest.mark.parametrize("generated, stale", [("20/11/2026", False), ("19/11/2026", True)])
def test_list_older_than_7_days(tmp_path, generated, stale):
    write_list(tmp_path, generated=generated)
    result = run([entity("Anything")], tmp_path)
    assert result["stale"] is stale


class Download:
    def __init__(self, content, status=200):
        self.content, self.status_code, self.headers = content, status, {"Last-Modified": "x"}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError("HTTP error")


def test_update_saves_the_list_and_its_dates(tmp_path):
    xml = ('<?xml version="1.0"?><Designations><DateGenerated>26/11/2026</DateGenerated>'
           + "".join(designation(f"X{i}", "Entity", [(f"NAME {i}", [], "Primary Name", None)])
                     for i in range(150)) + "</Designations>").encode()
    meta = sanctions.update(tmp_path, get=lambda url, **kw: Download(xml))
    assert meta["published_on"] == "2026-11-26" and meta["downloaded_at"] and meta["designations"] == 150
    assert {p.name for p in tmp_path.iterdir()} == {"UK-Sanctions-List.xml", "index.json", "meta.json"}


@pytest.mark.parametrize("content", [b"<html>not the list</html>", b"not xml at all",
                                     b'<Designations><DateGenerated>26/11/2026</DateGenerated></Designations>'])
def test_bad_download_keeps_the_old_copy(tmp_path, content):
    write_list(tmp_path)
    before = (tmp_path / sanctions.INDEX_FILE).read_text()
    with pytest.raises(RuntimeError):
        sanctions.update(tmp_path, get=lambda url, **kw: Download(content))
    assert (tmp_path / sanctions.INDEX_FILE).read_text() == before
    assert not (tmp_path / (sanctions.XML_FILE + ".tmp")).exists()


def test_screening_never_downloads(listdir, monkeypatch):
    monkeypatch.setattr(sanctions.requests, "get", lambda *a, **k: pytest.fail("downloaded"))
    run([entity("Anything")], listdir)


# ---------- Report ----------

class Client:
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None

    def __init__(self, officers=(), pscs=()):
        self.officers, self.pscs = list(officers), list(pscs)

    def get_company(self, number):
        return {"company_number": "00000009", "company_name": "PLAIN SHOP LTD", "company_status": "active",
                "date_of_creation": "2010-01-01",
                "previous_company_names": [{"name": "NORTHWIND TRADING LIMITED"}]}

    def get_officers(self, number): return self.officers
    def get_pscs(self, number): return self.pscs
    def get_psc_statements(self, number): return []
    def get_exemptions(self, number): return None
    def get_filing_history_page(self, number, categories, start, per_page=100): return None


def test_report_screens_previous_names_officers_and_owners(listdir, monkeypatch, capsys):
    monkeypatch.setenv("KYB_SANCTIONS_DIR", str(listdir))
    officers = [{"name": "PETROV, Ivan Sergeyevich", "officer_role": "director",
                 "date_of_birth": {"month": 3, "year": 1970}}]
    pscs = [{"kind": "individual-person-with-significant-control", "name": "Ms Anna Novak"}]
    report = build_report("00000009", client=Client(officers, pscs), today=TODAY)
    found = {(m["who"], m["result"]) for m in report["sanctions"]["matches"]}
    assert found == {("a previous name of the company", "match"), ("a director", "match"),
                     ("an owner", "possible")}
    assert report["risk"]["level"] == "High"
    assert report["sanctions"]["names_checked"] == 4
    assert {(x["role"], x["kind"]) for x in report["sanctions"]["subjects"]} == {
        ("the company", "entity"), ("a previous name of the company", "entity"), ("a director", "person"),
        ("an owner", "person")}
    assert all(set(x) == {"role", "name", "kind"} for x in report["sanctions"]["subjects"])
    assert any("a person must confirm any match" in item for item in report["limitations"])
    main.print_report(report)
    assert "Sanctions: 3 possible matches among 4 names checked" in capsys.readouterr().out


def test_report_without_a_local_list(capsys):
    report = build_report("00000009", client=Client(), today=TODAY)
    assert report["sanctions"]["checked"] is False
    assert "Sanctions were not checked: there is no local copy" in " ".join(report["limitations"])
    main.print_report(report)
    assert "Sanctions: Sanctions were not checked" in capsys.readouterr().out


def test_stale_list_adds_a_limitation(tmp_path, monkeypatch):
    write_list(tmp_path, generated="01/11/2026")
    monkeypatch.setenv("KYB_SANCTIONS_DIR", str(tmp_path))
    report = build_report("00000009", client=Client(), today=TODAY)
    assert any("26 days ago" in item for item in report["limitations"])


def test_subjects_include_the_ownership_chain():
    root = {"depth": 0, "company_number": "1", "company_name": "ROOT", "end": None, "children": [
        {"depth": 1, "company_number": "2", "company_name": "PARENT LTD", "end": None, "children": [
            {"depth": 2, "company_number": None, "company_name": "Far Owner", "end": "person", "children": []},
            {"depth": 2, "company_number": None, "company_name": "Offshore Co", "end": "non_uk", "children": []},
            {"depth": 2, "company_number": None, "company_name": "Hidden", "end": "protected", "children": []},
        ]}]}
    summary = {"company_name": "ROOT", "company_number": "1", "previous_company_names": []}
    subjects = sanctions_subjects({}, summary, [], [], root)
    assert [(s["role"], s["name"]) for s in subjects] == [
        ("the company", "ROOT"), ("a company in the ownership chain", "PARENT LTD"),
        ("an owner in the ownership chain", "Far Owner"), ("a company in the ownership chain", "Offshore Co")]


def test_sanctions_flag_wording_by_evidence():
    case = {"who": "a director", "subject_name": "X", "list_name": "Y", "list_entry_id": "R1",
            "regime": "Reg", "similarity": 91, "dob_comparison": "not_available", "matched_on": "name"}
    flag = rules.sanctions_flag("possible", case)
    assert flag["reason"] == ("Possible match on the UK Sanctions List: the name of a director (X) is 91% "
                              "similar to list entry 'Y' (R1, Reg); no date of birth to compare; "
                              "a person must confirm")
