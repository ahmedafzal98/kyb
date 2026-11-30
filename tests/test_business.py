"""What this company does (kyb/business.py): plain English from the company's own filing."""
from datetime import date

import pytest

from kyb import sic
from kyb.business import SOURCE_NOTE, describe_business, place_name
from kyb.service import build_report
from tests.test_service import FakeClient

TODAY = date(2026, 11, 30)
TESCO = {"sic_codes": ["47110"], "type": "plc", "date_of_creation": "1947-11-27", "company_status": "active",
         "registered_office_address": {"locality": "WELWYN GARDEN CITY"}}


def describe(**profile):
    return describe_business({**TESCO, **profile}, TODAY)


def test_normal_company():
    b = describe()
    assert b["sentence"] == ("Runs supermarkets and general stores selling mainly food, drink or tobacco. "
                             "A public company since 1947, with its registered office in Welwyn Garden City.")
    assert b["sector"] == "Retail"
    assert b["sic"] == [{"code": "47110", "official": sic.official("47110"), "plain": sic.plain("47110")}]
    assert (b["vague"], b["dormant"], b["previous_name"]) == (False, False, None)
    assert b["source_note"] == SOURCE_NOTE == ("As described by the company to Companies House. "
                                               "Companies House does not check this.")


@pytest.mark.parametrize("code", ["82990", "70229", "74909", "74990", "96090", "64209", "64999", "68100", "46900"])
def test_vague_code(code):
    b = describe(sic_codes=[code], type="ltd", date_of_creation="2019-03-01")
    assert b["vague"] is True
    assert b["sentence"].startswith(f"It describes its work only in very general terms (“{sic.plain(code)}”), "
                                    "so this doesn't tell you much about what it actually does. A private company since 2019")


def test_47190_is_not_vague():
    # Department stores really use it: "Other retail sale in non-specialised stores"
    b = describe(sic_codes=["47190"])
    assert b["vague"] is False
    assert b["sentence"].startswith("Runs general stores selling mainly goods other than food. ")


def test_vague_only_when_the_main_code_is_vague():
    assert describe(sic_codes=["47110", "82990"])["vague"] is False
    assert describe(sic_codes=["82990", "47110"])["vague"] is True


def test_dormant():
    b = describe(sic_codes=["99999"], type="ltd", date_of_creation="2021-05-04", registered_office_address={})
    assert b["sentence"] == "It says it is dormant: not trading. A private company since 2021."
    assert (b["dormant"], b["sector"], b["vague"]) == (True, "Dormant", False)


def test_no_sic_code():
    b = describe(sic_codes=[], type="llp")
    assert b["sentence"] == ("It hasn't given a business activity. A limited liability partnership since 1947, "
                             "with its registered office in Welwyn Garden City.")
    assert (b["sector"], b["sic"], b["vague"], b["dormant"]) == (None, [], False, False)
    assert describe_business({}, TODAY)["sentence"] == "It hasn't given a business activity. A company."


def test_up_to_four_codes_the_first_is_the_main_one():
    b = describe(sic_codes=["41202", "43999", "68100", "41201", "43210", "41202"])
    assert [s["code"] for s in b["sic"]] == ["41202", "43999", "68100", "41201"]
    assert b["sentence"].startswith("Builds homes. ")
    assert b["sector"] == "Construction"


def test_old_sic_2003_code_uses_the_official_description():
    b = describe(sic_codes=["7487"])
    official = sic.official("7487")
    assert official and sic.is_sic_2003("7487")
    assert b["sic"] == [{"code": "7487", "official": official, "plain": None}]
    assert b["sentence"].startswith(f"It uses an older (2003) business code: “{official}”.")
    assert (b["sector"], b["vague"]) == (None, False)


def test_unknown_code():
    b = describe(sic_codes=["12345"])
    assert b["sic"] == [{"code": "12345", "official": None, "plain": None}]
    assert b["sentence"].startswith("It gave a business code we do not recognise (12345).")
    assert b["sector"] is None


def test_previous_name_in_the_last_five_years():
    b = describe(previous_company_names=[
        {"name": "OLDER NAME LTD", "effective_from": "2010-01-01", "ceased_on": "2015-02-01"},
        {"name": "NGX TRADING LTD", "effective_from": "2015-02-01", "ceased_on": "2022-09-02"},
    ])
    assert b["previous_name"] == {"name": "NGX TRADING LTD", "until": "2022-09-02"}
    assert b["sentence"].endswith(" Previously called NGX TRADING LTD until September 2022.")


def test_previous_name_more_than_five_years_ago_is_not_mentioned():
    b = describe(previous_company_names=[{"name": "TESCO STORES (HOLDINGS) LIMITED", "ceased_on": "1983-08-25"}])
    assert b["previous_name"] is None
    assert "Previously" not in b["sentence"]
    # exactly five years ago still counts; one day more does not
    assert describe(previous_company_names=[{"name": "A LTD", "ceased_on": "2021-11-30"}])["previous_name"]
    assert describe(previous_company_names=[{"name": "A LTD", "ceased_on": "2021-11-29"}])["previous_name"] is None


@pytest.mark.parametrize("status, text", [
    ("dissolved", "A public company set up in 1947, now dissolved"),
    ("liquidation", "A public company set up in 1947, now in liquidation"),
    ("administration", "A public company set up in 1947, now in administration"),
])
def test_a_company_that_is_not_active(status, text):
    assert text in describe(company_status=status)["sentence"]


@pytest.mark.parametrize("raw, shown", [
    ("WELWYN GARDEN CITY", "Welwyn Garden City"), ("STOKE-ON-TRENT", "Stoke-on-Trent"),
    ("NEWCASTLE UPON TYNE", "Newcastle upon Tyne"), ("London", "London"), ("  LONDON ", "London"),
    ("Newcastle Upon Tyne", "Newcastle upon Tyne"), ("Leigh On Sea", "Leigh on Sea"), ("McLean Town", "McLean Town"),
    ("On The Hill", "On the Hill"),
])
def test_place_names(raw, shown):
    assert place_name(raw) == shown


def test_types_and_articles():
    assert "An overseas company since" in describe(type="oversea-company")["sentence"]
    assert "A company since" in describe(type="something-new")["sentence"]
    assert "A company limited by guarantee since" in describe(type="private-limited-guarant-nsc")["sentence"]


def test_deterministic_and_never_from_the_name():
    a = describe(company_name="BAKERY LTD")
    b = describe(company_name="BUILDERS LTD")
    assert a == b == describe()


def test_in_the_report_and_not_a_risk_flag():
    profile = {"company_number": "1", "company_name": "TEST LTD", "company_status": "active", "type": "ltd",
               "sic_codes": ["82990"], "date_of_creation": "2020-01-01"}
    report = build_report("1", client=FakeClient(profile), today=TODAY)
    assert report["business"]["vague"] is True
    assert report["business"] == describe_business(profile, TODAY)
    # The business text never reaches the flags or the score
    plain = sic.plain("82990")
    assert not any(plain in str(f) for f in report["red_flags"])
    without = build_report("1", client=FakeClient({**profile, "sic_codes": ["47110"]}), today=TODAY)
    assert (report["risk"]["score"], report["risk"]["level"]) == (without["risk"]["score"], without["risk"]["level"])
