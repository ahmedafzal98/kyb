"""Tests for the ownership tree. Uses a fake client; no real API calls are made."""
import pytest

import main
from kyb.client import CompaniesHouseClient
from kyb import jurisdictions, risk
from kyb.jurisdictions import classify
from kyb.ownership import OwnershipTree, compare_names, normalise_number, ownership_summary, walk
from kyb.service import build_report

EXEMPT = {"exemptions": {"x": {"exemption_type": "psc-exempt-as-trading-on-uk-regulated-market",
                               "items": [{"exempt_from": "2018-06-18"}]}}}
UK = {"country_registered": "England", "place_registered": "Companies House",
      "legal_authority": "Companies Act 2006"}


class FakeClient:
    """`owners` maps a company number to its PSC list; `companies` overrides profile fields."""
    def search_disqualified_officers(self, name, limit=50): return []
    def get_disqualified_officer(self, officer_id): return None
    def get_disqualified_corporate_officer(self, officer_id): return None

    def get_filing_history_page(self, number, categories, start, per_page=100):
        return None


    def __init__(self, owners, exemptions=None, statements=None, companies=None):
        self.companies, self.calls = companies or {}, []
        self.owners, self.exemptions, self.statements = owners, exemptions or {}, statements or {}

    def get_company(self, number):
        self.calls.append(("company", number))
        if number not in self.owners:
            return None
        return {"company_number": number, "company_name": f"CO {number}", "company_status": "active",
                **self.companies.get(number, {})}

    def get_officers(self, number): return []
    def get_pscs(self, number):
        self.calls.append(("pscs", number))
        return self.owners[number]

    def get_exemptions(self, number): return self.exemptions.get(number)
    def get_psc_statements(self, number): return self.statements.get(number, [])


def num(n):
    return str(n).zfill(8)


def corporate(n, **identification):
    return {"kind": "corporate-entity-person-with-significant-control", "name": f"Co {num(n)} Ltd.",
            "natures_of_control": ["voting-rights-75-to-100-percent"],
            "identification": {**UK, "registration_number": str(n), **identification}}


def person(name="Jane", **extra):
    return {"kind": "individual-person-with-significant-control", "name": name, **extra}


def build(owners, number=num(1), **kwargs):
    tree = OwnershipTree(FakeClient(owners, **kwargs), number)
    return tree.root, tree.flags


def codes(flags):
    return [f["code"] for f in flags]


def evidence(flag):
    return flag["evidence"][0]["value"]


def test_three_level_uk_chain_ending_in_exemption():
    root, flags = build({num(1): [corporate(2)], num(2): [corporate(3)], num(3): []},
                        exemptions={num(3): EXEMPT})
    nodes = list(walk(root))
    assert [(n["company_number"], n["depth"], n["end"]) for n in nodes] == [
        (num(1), 0, None), (num(2), 1, None), (num(3), 2, "exemption")]
    assert nodes[1]["control"] == ["voting-rights-75-to-100-percent"]
    assert nodes[1]["company_name"] == "CO 00000002"
    assert nodes[2]["detail"] == "psc-exempt-as-trading-on-uk-regulated-market"
    assert flags == []
    assert ownership_summary(root) == (
        "Owned through 2 UK companies; ends at a listed company (PSC exemption).")


def test_individual_owner():
    root, flags = build({num(1): [person()]})
    assert (root["children"][0]["end"], root["children"][0]["company_name"]) == ("person", "Jane")
    assert flags == []
    assert ownership_summary(root) == "Owned directly; ends at an individual owner."


def foreign(n, country, name="X"):
    return {**corporate(n, country_registered=country, place_registered=country,
                        legal_authority=country), "name": name}


def test_non_uk_owner():
    root, flags = build({num(1): [corporate(2)], num(2): [foreign("6133002", "Delaware", "Tpg Inc.")]})
    leaf = root["children"][0]["children"][0]
    assert (leaf["end"], leaf["company_number"], leaf["detail"]) == (
        "non_uk", None, "Delaware, United States")
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (["NON_UK_PSC"], "medium", 15)
    # Found at the company that has the non-UK owner, not at the root
    assert evidence(flags[0])["company_number"] == num(2)
    assert evidence(flags[0])["depth"] == 1
    assert evidence(flags[0])["country_registered"] == "Delaware"


@pytest.mark.parametrize("country", ["Belize", "Bvi", "Cayman Islands", "Panama", "Iran", "North Korea"])
def test_high_risk_owner(country):
    root, flags = build({num(1): [foreign(1, country)]})
    assert root["children"][0]["end"] == "high_risk_jurisdiction"
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["HIGH_RISK_JURISDICTION_PSC"], "high", 30)


def test_several_non_uk_owners_give_one_flag_per_code():
    owners = [foreign(1, "France", "A"), foreign(2, "Delaware", "B"), foreign(3, "Panama", "C"),
              foreign(1, "France", "A")]
    _, flags = build({num(1): owners})
    assert codes(flags) == ["NON_UK_PSC", "HIGH_RISK_JURISDICTION_PSC"]
    assert [f["points"] for f in flags] == [15, 30]
    assert [e["value"]["owner_name"] for e in flags[0]["evidence"]] == ["A", "B"]
    assert "A, an owner" in flags[0]["reason"] and "B, an owner" in flags[0]["reason"]
    assert all(set(e) == {"field", "value"} for e in flags[0]["evidence"])


@pytest.mark.parametrize("number", [None, "", "N/A"])
def test_uk_owner_without_usable_number(number):
    psc = {**corporate(1), "identification": {**UK, "registration_number": number}}
    root, flags = build({num(1): [psc]})
    assert root["children"][0]["end"] == "uk_no_number"
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["UK_PSC_NO_NUMBER"], "medium", 10)


def test_unclear_jurisdiction_is_not_followed():
    psc = {"kind": "corporate-entity-person-with-significant-control", "name": "X"}
    unclear = foreign(2, "Ruritania", "Y")
    root, flags = build({num(1): [psc, unclear], num(2): []})
    assert [c["end"] for c in root["children"]] == ["jurisdiction_unclear"] * 2
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["JURISDICTION_UNCLEAR"], "low", 5)


def test_name_mismatch_is_not_followed():
    root, flags = build({num(1): [{**corporate(2), "name": "Other Ltd"}], num(2): [person()]})
    leaf = root["children"][0]
    assert (leaf["end"], leaf["children"], leaf["detail"]) == (
        "number_mismatch", [], "number belongs to CO 00000002")
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["PSC_NAME_MISMATCH"], "medium", 10)
    assert "Owned directly" in ownership_summary(root)


def test_owner_filed_with_the_companys_own_number_is_a_mismatch_not_circular():
    _, flags = build({num(1): [{**corporate(1), "name": "Real Parent Ltd"}]})
    assert codes(flags) == ["PSC_NAME_MISMATCH"]


@pytest.mark.parametrize("filed, expected", [
    ("Tesco Plc", "exact"), ("TESCO P.L.C.", "exact"), ("Tesco L.L.P.", "exact"),
    ("tesco ltd.", "exact"), ("The Tesco Public Limited Company", "exact"),
    ("Old Name Ltd", "exact"),                # former name
    ("Tesco Stores Limited", "near"),         # contains
    ("Tescos Limited", "near"),               # similarity 90 or higher
    ("Tes Limited", "none"), ("Sainsbury Plc", "none"), ("Limited", "none"),
])
def test_name_matches(filed, expected):
    company = {"company_name": "TESCO PLC", "previous_company_names": [{"name": "OLD NAME LIMITED"}]}
    assert compare_names(filed, company)[0] == expected


@pytest.mark.parametrize("filed, registered", [
    ("Lion Capital General Partners Llp", "LION CAPITAL GENERAL PARTNER LLP"),
    ("The National Guild Of Spar Grocers", "THE NATIONAL GUILD OF SPAR LIMITED"),
])
def test_near_match_continues_the_chain(filed, registered):
    root, flags = build({num(1): [{**corporate(2), "name": filed}], num(2): [person()]},
                        companies={num(2): {"company_name": registered}})
    assert root["children"][0]["company_name"] == registered
    assert root["children"][0]["children"][0]["end"] == "person"
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["PSC_NAME_NEAR_MATCH"], "info", 0)
    assert evidence(flags[0])["registered_name"] == registered


@pytest.mark.parametrize("filed, registered", [
    ("Ulster Carpets Limited", "UCM US HOLDINGS LIMITED"),
    ("Clean Earth Ground Mount Ltd", "LOWER NINESTONES SOLAR PV LTD"),
])
def test_real_mismatches_stay_mismatches(filed, registered):
    assert compare_names(filed, {"company_name": registered})[0] == "none"


def test_name_matches_ampersand_and_spacing():
    assert compare_names("J. B. Smith & Sons Ltd", {"company_name": "JB SMITH AND SONS LIMITED"})[0] == "exact"


@pytest.mark.parametrize("status", ["dissolved", "liquidation", "administration"])
def test_parent_not_active(status):
    root, flags = build({num(1): [corporate(2)], num(2): [person()]},
                        companies={num(2): {"company_status": status}})
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["PARENT_NOT_ACTIVE"], "medium", 15)
    assert evidence(flags[0])["company_number"] == num(2)
    assert root["children"][0]["children"][0]["end"] == "person"


@pytest.mark.parametrize("status", ["active", "open", "registered", None])
def test_parent_with_ok_or_missing_status_is_not_flagged(status):
    _, flags = build({num(1): [corporate(2)], num(2): [person()]},
                     companies={num(2): {"company_status": status}})
    assert flags == []


def test_start_company_does_not_raise_parent_not_active():
    _, flags = build({num(1): [person()]}, companies={num(1): {"company_status": "dissolved"}})
    assert flags == []


def test_two_pscs_at_one_level():
    root, flags = build({num(1): [person(), corporate(2)], num(2): [person("Bob")]})
    assert [c["end"] for c in root["children"]] == ["person", None]
    assert root["children"][1]["children"][0]["company_name"] == "Bob"
    assert flags == []
    assert ownership_summary(root) == "Owned through 1 UK company; ends at 2 individual owners."


def test_circular_chain_with_no_real_owner_stays_high():
    root, flags = build({num(1): [corporate(2)], num(2): [corporate(1)]})
    assert root["children"][0]["children"][0]["end"] == "circular"
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["CIRCULAR_OWNERSHIP"], "high", 25)
    assert "real owner was still found" not in flags[0]["reason"]


@pytest.mark.parametrize("other_branch", ["person", "exemption"])
def test_circular_chain_with_a_real_owner_elsewhere_is_low(other_branch):
    """Like John Lewis: the trust company lists its own parent and an individual."""
    owners = {num(1): [corporate(2)], num(2): [corporate(3)], num(3): [corporate(2)]}
    exemptions = {}
    if other_branch == "person":
        owners[num(3)].append(person())
    else:
        owners[num(3)].append(corporate(4))
        owners[num(4)] = []
        exemptions = {num(4): EXEMPT}
    _, flags = build(owners, exemptions=exemptions)
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["CIRCULAR_OWNERSHIP"], "low", 5)
    assert flags[0]["reason"].endswith(
        "the loop exists, but a real owner was still found in another branch")
    assert risk.clause(flags[0]) == (
        "its ownership chain contains a loop, although a real owner was still found")


@pytest.mark.parametrize("other_end", ["non_uk", "unexplained"])
def test_circular_chain_with_only_other_ends_stays_high(other_end):
    owners = {num(1): [corporate(2), foreign(9, "France") if other_end == "non_uk" else corporate(5)],
              num(2): [corporate(1)], num(5): []}
    _, flags = build(owners)
    circular = [f for f in flags if f["code"] == "CIRCULAR_OWNERSHIP"][0]
    assert (circular["severity"], circular["points"]) == ("high", 25)
    assert evidence(flags[0])["company_number"] == num(2)


def test_company_that_owns_itself():
    assert codes(build({num(1): [corporate(1)]})[1]) == ["CIRCULAR_OWNERSHIP"]


def test_same_company_in_two_branches_is_not_circular_and_flags_once():
    root, flags = build({num(1): [corporate(2), corporate(3)], num(2): [corporate(4)],
                         num(3): [corporate(4)], num(4): []})
    assert [c["children"][0]["end"] for c in root["children"]] == ["unexplained", "unexplained"]
    assert codes(flags) == ["NO_PSC_UNEXPLAINED"]


def test_depth_limit():
    root, flags = build({num(n): [corporate(n + 1)] for n in range(1, 9)})
    client = FakeClient({num(n): [corporate(n + 1)] for n in range(1, 9)})
    OwnershipTree(client, num(1))
    assert ("company", num(6)) in client.calls   # profile only
    assert ("pscs", num(6)) not in client.calls
    assert ("company", num(7)) not in client.calls
    last = list(walk(root))[-1]
    assert (last["company_name"], last["status"]) == ("CO 00000006", "active")
    assert (last["depth"], last["end"], last["company_number"]) == (5, "depth_limit", num(6))
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["OWNERSHIP_DEPTH_LIMIT"], "info", 0)
    assert evidence(flags[0])["company_number"] == num(6)


@pytest.mark.parametrize("ceased", [{"ceased": True}, {"ceased_on": "2020-01-01"}])
def test_ceased_psc_is_ignored(ceased):
    root, _ = build({num(1): [person("Old", **ceased), person("New")]})
    assert [c["company_name"] for c in root["children"]] == ["New"]


def test_unexplained_at_a_higher_level():
    root, flags = build({num(1): [corporate(2)], num(2): []})
    assert root["children"][0]["end"] == "unexplained"
    assert (codes(flags), flags[0]["severity"], flags[0]["points"]) == (
        ["NO_PSC_UNEXPLAINED"], "high", 25)
    assert evidence(flags[0])["company_number"] == num(2)


def test_statement_ends_the_chain_and_ceased_statement_does_not():
    active = {"statement": "no-individual-or-entity-with-signficant-control"}
    root, flags = build({num(1): []}, statements={num(1): [active]})
    assert (root["end"], root["detail"], flags) == ("statement", active["statement"], [])
    root, _ = build({num(1): []}, statements={num(1): [{**active, "ceased_on": "2020-01-01"}]})
    assert root["end"] == "unexplained"


@pytest.mark.parametrize("kind, end", [
    ("super-secure-person-with-significant-control", "protected"),
    ("individual-beneficial-owner", "person"),
    ("super-secure-beneficial-owner", "protected"),
    ("something-new", "other"),
])
def test_other_kinds_are_leaves(kind, end):
    root, flags = build({num(1): [{"kind": kind}]})
    assert (root["children"][0]["end"], flags) == (end, [])
    ownership_summary(root)


def test_owner_number_not_found():
    root, flags = build({num(1): [corporate(2)]})
    assert root["children"][0]["end"] == "not_found"
    assert (codes(flags), flags[0]["points"]) == (["OWNER_NOT_FOUND"], 10)


@pytest.mark.parametrize("value, expected", [
    ("445790", "00445790"), ("00445790", "00445790"), ("Sc206489", "SC206489"),
    ("Ni 022358", "NI022358"), ("OC1234", "OC001234"), (445790, "00445790"),
    ("N/A", None), ("", None), (None, None), ("0", None), ("510 268 337", None), ("../x", None),
])
def test_normalise_number(value, expected):
    assert normalise_number(value) == expected


@pytest.mark.parametrize("country, place, law, expected", [
    # Free text seen in real PSC records
    ("England & Wales", "Companies House", "Uk Companies Act", "uk"),
    ("England And Wales", "Companies House", "Limited By Shares", "uk"),
    ("England And Wales", "Register Od Companies (England And Wales)", "English Law", "uk"),
    ("England", "Companies House Register (Uk)", "England And Wales", "uk"),
    ("England", "Uk Companies House", "Companies Act 2006", "uk"),
    ("England", "England & Wales", "Small Companies Act 2006", "uk"),
    ("England", "Companies House", "Companies Act", "uk"),
    ("England", "Companies House", "Limited Liability Partnerships Act 2000", "uk"),
    ("Northern Ireland", "Northern Ireland", "Uk Company Law", "uk"),
    ("Scotland", "Register Of Companies", "Scotland", "uk"),
    ("Uk", "Companies House", "England & Wales", "uk"),
    ("United Kingdom", "Companies House Cardiff", "Companies Act 2006", "uk"),
    ("United Kingdom", "Registrar Of Companies, Scotland", "Scots Law, Scotland", "uk"),
    ("United Kingdom", "N/A", "Section 186 Icta 1988", "uk"),
    (None, None, "Companies Act 2006", "uk"),
    (None, None, "England And Wales", "uk"),
    (None, None, "United Kingdom", "uk"),
    ("Belize", "Belize", "International Business Companies Act Belize", "high_risk"),
    ("Delaware, United States", "Listed On The Nyse", "Delaware, United States", "non_uk"),
    ("Delaware", "Delaware Company Registry", "Delaware", "non_uk"),
    ("France", "Trade And Companies Register Of Lyon", "France", "non_uk"),
    ("France", "France", "French", "non_uk"),
    # Other UK variants
    ("London", "Companies House", None, "uk"),
    ("U.K.", None, None, "uk"),
    ("Great Britain", None, None, "uk"),
    (None, "Companies House", None, "uk"),
    # Not UK
    ("Jersey", "Jersey Companies Registry", "Companies (Jersey) Law 1991", "non_uk"),
    ("Jersey, United Kingdom", None, None, "non_uk"),
    ("United Kingdom", "Guernsey Registry", "Guernsey", "non_uk"),
    ("United Kingdom", None, "Companies (Jersey) Law 1991", "non_uk"),
    ("Isle Of Man", "Companies Registry", "Companies Act 2006", "non_uk"),
    (None, None, "Isle Of Man Companies Act 2006", "non_uk"),
    ("Australia", "New South Wales", "Corporations Act", "non_uk"),
    ("New Jersey", None, None, "non_uk"),
    ("Ireland", "Companies Registration Office", "Irish", "non_uk"),
    ("Curaçao", None, None, "non_uk"),
    ("Cote D'Ivoire", None, None, "non_uk"),
    ("Vietnam", None, None, "non_uk"),
    ("British Virgin Islands", "Bvi", "Bvi Business Companies Act 2004", "high_risk"),
    ("B.V.I.", None, None, "high_risk"),
    ("Democratic People's Republic Of Korea", None, None, "high_risk"),
    ("Republic Of Korea", None, None, "non_uk"),
    # Cannot be classified
    ("England", "Companies House", "Delaware", "unclear"),
    ("Ruritania", None, None, "unclear"),
    ("N/A", "Registrar Of Companies", "Companies Act", "unclear"),
    (None, None, None, "unclear"),
])
def test_classify(country, place, law, expected):
    assert classify({"country_registered": country, "place_registered": place,
                     "legal_authority": law})[0] == expected


def test_new_jersey_is_not_jersey():
    assert classify({"country_registered": "New Jersey"})[1] == "United States"
    assert classify({"country_registered": "Jersey"})[1] == "Jersey"


def test_config_terms_belong_to_one_jurisdiction():
    import json
    data = json.loads(jurisdictions.CONFIG_FILE.read_text(encoding="utf-8"))
    groups = [g["countries"] for g in data["risk_groups"].values()] + [data["other_non_uk"]]
    seen = {jurisdictions.normalise_text(t): jurisdictions.UK for t in data["uk_terms"]}
    for countries in groups:
        for name, spellings in countries.items():
            for term in (name, *spellings):
                assert seen.setdefault(jurisdictions.normalise_text(term), name) == name


def test_report_and_printed_tree(monkeypatch, capsys):
    report = build_report(num(1), client=FakeClient({num(1): [corporate(2)], num(2): [person()]}))
    assert report["ownership_summary"] == "Owned through 1 UK company; ends at an individual owner."
    assert report["jurisdiction_list"] == {"version": "v1", "last_reviewed": "2026-11-26"}
    main.print_tree(report["ownership"])
    assert capsys.readouterr().out.splitlines() == [
        " CO 00000001 (00000001)",
        " └─ CO 00000002 (00000002) | voting rights 75-100%",
        "    └─ Jane | ends: person",
    ]


# ---------- Client cache and pagination ----------

class FakeSession:
    def __init__(self, pages):
        self.pages, self.calls = pages, []

    def get(self, url, params=None, timeout=None):
        self.calls.append(params)
        body = self.pages[(params or {}).get("start_index", 0)]
        return type("Response", (), {"status_code": 200 if body else 404, "ok": bool(body),
                                     "json": lambda self: body})()


def make_client(pages):
    client = CompaniesHouseClient("test", "https://example.invalid")
    client.session = FakeSession(pages)
    return client


@pytest.mark.parametrize("body", [{"company_number": "1"}, None])
def test_cache_sends_each_request_once(body):
    client = make_client({0: body})
    assert client.get_company("1") == client.get_company("1") == body
    assert client.call_count == len(client.session.calls) == 1


def test_psc_list_reads_all_pages_even_if_the_api_returns_25_at_a_time():
    client = make_client({0: {"items": [{"n": i} for i in range(25)], "total_results": 30},
                          25: {"items": [{"n": i} for i in range(25, 30)], "total_results": 30}})
    assert len(client.get_pscs("1")) == 30
    assert client.call_count == 2
