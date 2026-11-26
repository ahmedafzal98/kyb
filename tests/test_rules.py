"""Tests for the red-flag rules. No API calls are made."""
from datetime import date

import pytest

from kyb import rules
from kyb.profile import format_age

TODAY = date(2026, 11, 26)


def test_clean_company_has_no_flags():
    company = {
        "company_status": "active", "date_of_creation": "1947-11-27",
        "accounts": {"overdue": False}, "confirmation_statement": {"overdue": False},
        "has_insolvency_history": False, "has_been_liquidated": False,
        "registered_office_is_in_dispute": False,
        "undeliverable_registered_office_address": False,
        "previous_company_names": [{"name": "OLD", "ceased_on": "1983-08-25"}],
    }
    assert rules.find_red_flags(company, TODAY) == []


def test_missing_fields_only_flag_missing_status():
    flags = rules.find_red_flags({}, TODAY)
    assert [f["code"] for f in flags] == ["STATUS_UNKNOWN"]
    assert (flags[0]["severity"], flags[0]["points"]) == ("info", 0)
    assert flags[0]["evidence"] == [{"field": "company_status", "value": None}]


# ---------- NOT_ACTIVE ----------

def test_not_active_dissolved():
    assert rules.not_active({"company_status": "dissolved"}, TODAY) == {
        "code": "NOT_ACTIVE", "severity": "hard_stop", "points": 0,
        "reason": "Company status is 'dissolved', not active",
        "evidence": [{"field": "company_status", "value": "dissolved"}],
    }


@pytest.mark.parametrize("status", [
    "dissolved", "closed", "converted-closed", "removed", "liquidation", "administration",
    "receivership", "insolvency-proceedings", "voluntary-arrangement",
])
def test_other_statuses_are_hard_stop(status):
    company = {"company_status": status}
    assert rules.not_active(company, TODAY)["severity"] == "hard_stop"
    assert rules.status_unknown(company, TODAY) is None


@pytest.mark.parametrize("status", ["active", "open", "registered"])
def test_ok_statuses_are_not_flagged(status):
    assert rules.find_red_flags({"company_status": status}, TODAY) == []


# ---------- YOUNG_COMPANY ----------

@pytest.mark.parametrize("created, points", [
    ("2026-11-26", 15),    # created today
    ("2026-05-27", 15),    # one day short of 6 months
    ("2026-05-26", 8),     # exactly 6 months
    ("2025-11-27", 8),     # one day short of 12 months
    ("2025-11-26", 8),     # exactly 12 months
    ("2025-11-25", None),  # 12 months and one day
    ("1947-11-27", None),
    ("not a date", None),
    (None, None),
])
def test_young_company(created, points):
    flag = rules.young_company({"date_of_creation": created}, TODAY)
    assert (flag and flag["points"]) == points


def test_young_company_flag_shape():
    assert rules.young_company({"date_of_creation": "2026-07-20"}, TODAY) == {
        "code": "YOUNG_COMPANY", "severity": "medium", "points": 15,
        "reason": "Company is 4 months old",
        "evidence": [{"field": "date_of_creation", "value": "2026-07-20"}],
    }


def test_young_company_missing_date():
    assert rules.young_company({}, TODAY) is None


def test_young_company_leap_day():
    company = {"date_of_creation": "2024-02-29"}
    assert rules.young_company(company, date(2025, 2, 28))["points"] == 8
    assert rules.young_company(company, date(2025, 3, 1)) is None


# ---------- OVERDUE_FILINGS ----------

@pytest.mark.parametrize("company, fields, reason", [
    ({"accounts": {"overdue": True}}, ["accounts.overdue"], "Accounts are overdue"),
    ({"accounts": {"next_accounts": {"overdue": True}}},
     ["accounts.next_accounts.overdue"], "Accounts are overdue"),
    ({"confirmation_statement": {"overdue": True}},
     ["confirmation_statement.overdue"], "Confirmation statement is overdue"),
    ({"accounts": {"overdue": True}, "confirmation_statement": {"overdue": True}},
     ["accounts.overdue", "confirmation_statement.overdue"],
     "Accounts and confirmation statement are overdue"),
])
def test_overdue_filings(company, fields, reason):
    flag = rules.overdue_filings(company, TODAY)
    assert flag == {
        "code": "OVERDUE_FILINGS", "severity": "medium", "points": 15, "reason": reason,
        "evidence": [{"field": f, "value": True} for f in fields],
    }


@pytest.mark.parametrize("company", [
    {}, {"accounts": None, "confirmation_statement": None}, {"accounts": {"overdue": False}},
])
def test_no_overdue_filings(company):
    assert rules.overdue_filings(company, TODAY) is None


# ---------- ADDRESS_ISSUE ----------

@pytest.mark.parametrize("field", [
    "registered_office_is_in_dispute", "undeliverable_registered_office_address",
])
def test_address_issue(field):
    flag = rules.address_issue({field: True}, TODAY)
    assert (flag["code"], flag["severity"], flag["points"]) == ("ADDRESS_ISSUE", "medium", 15)
    assert flag["evidence"] == [{"field": field, "value": True}]


def test_address_issue_lists_both_triggers():
    fields = ["registered_office_is_in_dispute", "undeliverable_registered_office_address"]
    flag = rules.address_issue(dict.fromkeys(fields, True), TODAY)
    assert flag["evidence"] == [{"field": f, "value": True} for f in fields]


def test_address_issue_names_the_default_address():
    company = {"registered_office_is_in_dispute": True, "registered_office_address": {
        "address_line_1": "4385, 1 - Companies House Default Address", "locality": "Cardiff"}}
    flag = rules.address_issue(company, TODAY)
    assert flag["reason"] == ("Companies House moved the company to its default address; "
                              "registered office address is in dispute")
    assert len(flag["evidence"]) == 2


def test_no_address_issue():
    assert rules.address_issue({}, TODAY) is None
    assert rules.address_issue({"registered_office_is_in_dispute": False}, TODAY) is None


# ---------- RECENT_NAME_CHANGE ----------

@pytest.mark.parametrize("ceased, flagged", [
    ("2026-10-01", True),
    ("2025-11-26", True),   # exactly 12 months
    ("2025-11-25", False),  # 12 months and one day
    (None, False),
])
def test_recent_name_change(ceased, flagged):
    company = {"previous_company_names": [{"name": "OLD LTD", "ceased_on": ceased}]}
    assert bool(rules.recent_name_change(company, TODAY)) is flagged


def test_name_change_uses_most_recent_name():
    company = {"previous_company_names": [
        {"name": "FIRST LTD", "ceased_on": "2010-01-01"},
        {"name": "SECOND LTD", "ceased_on": "2026-10-01"},
    ]}
    flag = rules.recent_name_change(company, TODAY)
    assert (flag["code"], flag["severity"], flag["points"]) == ("RECENT_NAME_CHANGE", "low", 8)
    assert flag["evidence"] == [
        {"field": "previous_company_names.ceased_on", "value": "2026-10-01"}]
    assert "SECOND LTD" in flag["reason"]


@pytest.mark.parametrize("company", [
    {}, {"previous_company_names": []}, {"previous_company_names": None},
    {"previous_company_names": [{}]},
])
def test_no_previous_names(company):
    assert rules.recent_name_change(company, TODAY) is None


# ---------- INSOLVENCY_HISTORY ----------

@pytest.mark.parametrize("field", ["has_insolvency_history", "has_been_liquidated"])
def test_insolvency_history(field):
    flag = rules.insolvency_history({field: True}, TODAY)
    assert (flag["code"], flag["severity"], flag["points"]) == ("INSOLVENCY_HISTORY", "high", 25)
    assert flag["evidence"] == [{"field": field, "value": True}]


@pytest.mark.parametrize("status", [
    "liquidation", "administration", "receivership", "insolvency-proceedings",
    "voluntary-arrangement",
])
def test_insolvency_status_triggers_even_if_fields_are_false(status):
    company = {"company_status": status, "has_insolvency_history": False, "has_been_liquidated": False}
    flag = rules.insolvency_history(company, TODAY)
    assert flag["evidence"] == [{"field": "company_status", "value": status}]
    assert flag["reason"] == f"Company has status '{status}'"


def test_insolvency_link_triggers_even_if_fields_are_false():
    company = {"links": {"insolvency": "/x"}, "has_insolvency_history": False}
    flag = rules.insolvency_history(company, TODAY)
    assert flag["evidence"] == [{"field": "links.insolvency", "value": "/x"}]


def test_insolvency_lists_all_triggers_in_one_flag():
    company = {"company_status": "liquidation", "has_insolvency_history": True,
               "has_been_liquidated": True, "links": {"insolvency": "/x"}}
    flag = rules.insolvency_history(company, TODAY)
    assert flag["points"] == 25
    assert {e["field"] for e in flag["evidence"]} == {
        "company_status", "has_insolvency_history", "has_been_liquidated", "links.insolvency"}


def test_dissolved_alone_is_not_insolvency():
    assert rules.insolvency_history({"company_status": "dissolved"}, TODAY) is None


def test_no_insolvency_history():
    assert rules.insolvency_history({}, TODAY) is None
    assert rules.insolvency_history({"has_insolvency_history": False}, TODAY) is None


# ---------- Age text ----------

@pytest.mark.parametrize("months, text", [
    (0, "0 months"), (1, "1 month"), (11, "11 months"), (12, "1 year"), (13, "1 year 1 month"),
    (24, "2 years"), (947, "78 years 11 months"),
])
def test_format_age(months, text):
    assert format_age(months) == text


def test_exactly_12_months_reads_as_one_year():
    assert rules.young_company({"date_of_creation": "2025-11-26"}, TODAY)["reason"] == "Company is 1 year old"
