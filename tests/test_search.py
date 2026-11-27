"""Ranking of Companies House search results for the search box."""
import pytest
from fastapi.testclient import TestClient

from kyb import api
from kyb.apikeys import KeyStore
from kyb.search import match_group, rank_results, simplify, suggestions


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


# ---------- As-you-type suggestions (alphabetical search) ----------

def alpha(*rows):
    """Alphabetical search items: (name, status[, number])."""
    return [{"company_name": r[0], "company_status": r[1], "company_number": r[2] if len(r) > 2 else f"A{i:07d}",
             "kind": "searchresults#alphabetical"} for i, r in enumerate(rows, 1)]


# Part of the real alphabetical answer for "melli" (cached 28 Nov 2026), with names just before it
MELLI_ALPHA = alpha(("MELLEX LTD", "active"), ("MELLHOUSE LTD", "dissolved"),
                    ("MELLI LIMITED", "active"), ("MELLIAH LTD", "dissolved"), ("MELLIA PROJECTS LIMITED", "active"),
                    ("MELLI BANK PLC", "active", "04152338"), ("MELLI CENTRE LIMITED", "dissolved"),
                    ("MELLI DESIGN LIMITED", "active"), ("THE MELLIE COMPANY LTD", "active"))


def test_suggestions_keep_only_matching_names_whole_words_first():
    out = suggestions("melli", MELLI_ALPHA, limit=8)
    assert names(out) == ["MELLI LIMITED", "MELLI BANK PLC", "MELLI DESIGN LIMITED", "MELLI CENTRE LIMITED",
                          "MELLIA PROJECTS LIMITED", "MELLIAH LTD", "THE MELLIE COMPANY LTD"]
    assert "MELLEX LTD" not in names(out)  # sorts just before the query, does not match
    assert set(out[0]) == {"title", "company_number", "company_status", "date_of_creation", "address_snippet"}


def test_suggestions_drop_space_only_matches_and_duplicates_and_respect_the_limit():
    items = alpha(("TESCO PLC", "active", "00445790"), ("TES COAI LTD", "dissolved"),
                  ("TESCO AQUA (1LP) LIMITED", "dissolved", "X1"), ("TESCO AQUA (1LP) LIMITED", "dissolved", "X1"),
                  ("THE TESCO AQUA LIMITED PARTNERSHIP", "active"))
    out = suggestions("tesco", items, limit=8)
    assert names(out) == ["TESCO PLC", "TESCO AQUA (1LP) LIMITED", "THE TESCO AQUA LIMITED PARTNERSHIP"]
    assert len(suggestions("tesco", items, limit=1)) == 1


def test_suggestions_keep_a_number_match():
    out = suggestions("04152338", MELLI_ALPHA)
    assert names(out) == ["MELLI BANK PLC"]


def test_whole_word_comes_first_within_starts_with():
    ranked = rank_results("tes", items(("TESAAC PROPERTIES LTD", "active"), ("T.E.S. LIMITED", "active"),
                                       ("TES ABERDEEN LIMITED", "dissolved")))
    assert names(ranked) == ["T.E.S. LIMITED", "TES ABERDEEN LIMITED", "TESAAC PROPERTIES LTD"]


def test_the_api_uses_alphabetical_search_only_for_suggestions(tmp_path):
    calls = []

    class Client:
        def search_companies(self, q, limit):
            calls.append(("search", q, limit))
            return [{**i, "date_of_creation": None, "address_snippet": None} for i in TES]

        def alphabetical_search(self, q, limit):
            calls.append(("alphabetical", q, limit))
            return MELLI_ALPHA

    keys = KeyStore(tmp_path / "k.sqlite3")
    key = keys.create("website")
    client = TestClient(api.create_app(client_factory=lambda use_cache=True: Client(), key_store=keys,
                                       settings={"requests_per_minute": 9, "cors_origins": []}))
    body = client.get("/v1/search?q=melli&limit=3&suggest=true", headers={"X-API-Key": key}).json()
    assert [r["name"] for r in body["results"]] == ["MELLI LIMITED", "MELLI BANK PLC", "MELLI DESIGN LIMITED"]
    assert calls == [("alphabetical", "melli", 20)]
    body = client.get("/v1/search?q=tes", headers={"X-API-Key": key}).json()
    assert calls[-1] == ("search", "tes", 10)
    assert len(body["results"]) == len(TES)  # the full search keeps everything, ranked
