"""Ranking of Companies House search results for the search box."""
import pytest
from fastapi.testclient import TestClient

from kyb import api
from kyb.apikeys import KeyStore
from kyb.search import match_group, rank_results, simplify


def items(*rows):
    """rows of (name, status) or (name, status, number)."""
    return [{"title": r[0], "company_status": r[1], "company_number": r[2] if len(r) > 2 else f"{i:08d}"}
            for i, r in enumerate(rows, 1)]


def names(ranked):
    return [i["title"] for i in ranked]


# The real Companies House answer for "tes" (cached 27 Nov 2026), in its own order
TES = items(*[(n, "active") for n in (
    "ABERDEEN DRIVING SCHOOL LTD", "ALBUM GROUP LIMITED", "ARIKELL LTD", "CIAO FABRICS BY HILARY LTD",
    "DHIYA - SUBSTATION P&C ENGINEERING LTD", "FLNNL PROPCO LIMITED", "HMRE VAT LTD", "KFORD TYRES (GORNAL) LTD",
    "LIGO LTD", "MOLLY MURATOV LTD", "NURSE MEL AESTHETICS LTD", "ODD HOURS LTD", "PREMIER PMI LIMITED",
    "SALA TECHNOLOGIES LIMITED", "TASTY OASIS RESTAURANT LTD", "TELSAN CAD LTD", "T.E.S. LIMITED",
    "TESAAC PROPERTIES LTD", "TESAAL IMPEX LTD", "TESAA PROPERTIES LTD")])


def test_tes_puts_names_starting_with_tes_first_and_drops_nothing():
    ranked = rank_results("tes", TES)
    assert names(ranked)[:4] == ["T.E.S. LIMITED", "TESAAC PROPERTIES LTD", "TESAAL IMPEX LTD", "TESAA PROPERTIES LTD"]
    assert len(ranked) == len(TES)
    # The others keep Companies House's order
    assert names(ranked)[4:6] == ["ABERDEEN DRIVING SCHOOL LTD", "ALBUM GROUP LIMITED"]


def test_tesco_groups_then_active_before_dissolved():
    ranked = rank_results("tesco", items(
        ("ONE STOP TESCO EXPRESS LTD", "active"),
        ("TESCO OLD LTD", "dissolved"),
        ("FOOD RETAIL (UK) LTD", "active"),
        ("TESCO STORES LIMITED", "active"),
        ("MYTESCOSHOP LTD", "active"),
        ("TESCO PLC", "active"),
        ("THE TESCO PENSION TRUSTEE LIMITED", "liquidation"),
        ("A TESCO FRANCHISE LTD", "dissolved"),
    ))
    assert names(ranked) == [
        "TESCO STORES LIMITED", "TESCO PLC", "TESCO OLD LTD",            # starts with
        "ONE STOP TESCO EXPRESS LTD", "THE TESCO PENSION TRUSTEE LIMITED", "A TESCO FRANCHISE LTD",  # a word
        "MYTESCOSHOP LTD",                                               # inside a word
        "FOOD RETAIL (UK) LTD",                                          # the rest
    ]


def test_melli():
    ranked = rank_results("melli", items(
        ("CAMELLIA PLC", "active"), ("MELLI BANK PLC", "active"), ("NURSE MEL AESTHETICS LTD", "active"),
        ("BANK MELLI IRAN", "dissolved"),
    ))
    assert names(ranked) == ["MELLI BANK PLC", "BANK MELLI IRAN", "CAMELLIA PLC", "NURSE MEL AESTHETICS LTD"]


@pytest.mark.parametrize("query", ["00445790", "445790", " 00445790 "])
def test_a_company_number_puts_that_company_first(query):
    ranked = rank_results(query, items(
        ("TESCO STORES LIMITED", "active", "00519500"), ("TESCO PLC", "active", "00445790")))
    assert names(ranked)[0] == "TESCO PLC"


def test_matching_ignores_case_and_punctuation():
    assert simplify("T.E.S. LIMITED") == "tes limited"
    assert match_group("o'brien", "OBRIEN & SONS LTD") == 1
    assert match_group("marks and", "MARKS AND SPENCER PLC") == 1
    assert match_group("", "ANY LTD") == 4


def test_the_api_returns_ranked_results(tmp_path):
    class Client:
        def search_companies(self, q, limit):
            return [{**i, "date_of_creation": None, "address_snippet": None} for i in TES]

    keys = KeyStore(tmp_path / "k.sqlite3")
    key = keys.create("website")
    app = api.create_app(client_factory=lambda use_cache=True: Client(), key_store=keys,
                         settings={"requests_per_minute": 5, "cors_origins": []})
    body = TestClient(app).get("/v1/search?q=tes", headers={"X-API-Key": key}).json()
    assert [r["name"] for r in body["results"]][:4] == [
        "T.E.S. LIMITED", "TESAAC PROPERTIES LTD", "TESAAL IMPEX LTD", "TESAA PROPERTIES LTD"]
