"""Round 4: DIRECTOR_LIVES_HIGH_RISK and identity verification for owners (PSCs)."""
import pytest

from kyb import rules
from kyb.officers import OfficerChecks
from kyb.risk import clause
from tests.test_officers import SUBJECT, TODAY, FakeClient, codes, officer

OVERDUE = {"appointment_verification_statement_due_on": "2026-01-15"}
DONE = {"appointment_verification_start_on": "2026-07-01",
        "appointment_verification_end_on": "9999-12-31"}


def run(officers, pscs=(), company=SUBJECT):
    return OfficerChecks(FakeClient({}), company, officers, set(), TODAY, pscs=list(pscs))


def flag(result, code):
    return next(f for f in result.flags if f["code"] == code)


def psc(name="Mr John Smith", idv=OVERDUE, kind="individual-person-with-significant-control",
        born=None, **extra):
    record = {"name": name, "kind": kind, "identity_verification_details": idv, **extra}
    if born:
        record["date_of_birth"] = born
    return record


# ---------- DIRECTOR_LIVES_HIGH_RISK ----------

@pytest.mark.parametrize("residence, flagged", [
    ("Iran", True), ("Cayman Islands", True), ("Panama", True),
    ("England", False), ("Spain", False), (None, False), ("", False), ("Somewhere", False),
    ("Angola", False),  # FATF grey list is not high risk
])
def test_director_lives_high_risk(residence, flagged):
    people = [officer("a", residence=residence), officer("b", residence="England")]
    result = run(people)
    assert ("DIRECTOR_LIVES_HIGH_RISK" in codes(result)) is flagged
    if flagged:
        f = flag(result, "DIRECTOR_LIVES_HIGH_RISK")
        assert (f["severity"], f["points"]) == ("medium", 15)
        assert f["evidence"] == [{"field": "officer", "value": {
            "name": "OFFICER a", "role": "director", "country_of_residence": residence,
            "jurisdiction": residence}}]


def test_nationality_is_never_used():
    result = run([officer(residence="England", nationality="Iranian")])
    assert "DIRECTOR_LIVES_HIGH_RISK" not in codes(result)


def test_one_flag_with_one_evidence_item_per_person():
    people = [officer("a", residence="Iran"), officer("b", residence="Panama"),
              officer("c", residence="England")]
    result = run(people)
    f = flag(result, "DIRECTOR_LIVES_HIGH_RISK")
    assert [e["value"]["name"] for e in f["evidence"]] == ["OFFICER a", "OFFICER b"]
    assert f["points"] == 15
    assert clause(f) == "2 directors live in high-risk or secrecy jurisdictions (Iran and Panama)"


@pytest.mark.parametrize("role, flagged", [
    ("director", True), ("llp-member", True), ("llp-designated-member", True),
    ("secretary", False), ("corporate-director", False),
])
def test_director_high_risk_roles(role, flagged):
    result = run([officer(role=role, residence="Iran"), officer("b", residence="England")])
    assert ("DIRECTOR_LIVES_HIGH_RISK" in codes(result)) is flagged


def test_llp_member_wording():
    result = run([officer(role="llp-member", residence="Iran"), officer("b", residence="England")])
    assert clause(flag(result, "DIRECTOR_LIVES_HIGH_RISK")) == (
        "an LLP member lives in a high-risk or secrecy jurisdiction (Iran)")


def test_does_not_replace_all_directors_overseas():
    result = run([officer("a", residence="Iran"), officer("b", residence="Spain")])
    assert {"DIRECTOR_LIVES_HIGH_RISK", "ALL_DIRECTORS_OVERSEAS"} <= set(codes(result))
    # A foreign corporate owner drops ALL_DIRECTORS_OVERSEAS, not this flag
    owned = OfficerChecks(FakeClient({}), SUBJECT, [officer(residence="Iran")], set(), TODAY,
                          foreign_owner=True)
    assert codes(owned) == ["DIRECTOR_LIVES_HIGH_RISK"]


# ---------- IDV_INCOMPLETE for owners ----------

def test_owner_idv_overdue_is_flagged_with_owner_wording():
    result = run([officer()], [psc()])
    f = flag(result, "IDV_INCOMPLETE")
    assert (f["severity"], f["points"]) == ("medium", 8)
    assert f["evidence"] == [{"field": "ownership", "value": {
        "company_number": "00000001", "company_name": "TESCO STORES LIMITED", "depth": 0,
        "owner_name": "Mr John Smith", "owner_kind": "person", "due_on": "2026-01-15"}}]
    assert "an owner" in f["reason"]
    assert clause(f) == "an owner's identity verification is past its due date"


@pytest.mark.parametrize("record", [
    psc(idv=DONE), psc(idv=None), psc(idv={}),
    psc(idv={"appointment_verification_statement_due_on": "2027-01-15"}),
    psc(kind="corporate-entity-person-with-significant-control"),
    psc(ceased_on="2025-01-01"), psc(ceased=True),
])
def test_owner_idv_not_flagged(record):
    assert "IDV_INCOMPLETE" not in codes(run([officer()], [record]))


def test_owner_idv_not_raised_for_inactive_companies():
    result = run([officer()], [psc()], {**SUBJECT, "company_status": "dissolved"})
    assert "IDV_INCOMPLETE" not in codes(result)


@pytest.mark.parametrize("owner_born, counted_once", [
    (None, True), ({"month": 3, "year": 1970}, True), ({"month": 4, "year": 1970}, False),
])
def test_officer_who_is_also_an_owner_counts_once(owner_born, counted_once):
    director = {**officer(idv=OVERDUE), "name": "SMITH, John", "date_of_birth": {"month": 3, "year": 1970}}
    result = run([director], [psc("Mr John Smith", born=owner_born)])
    f = flag(result, "IDV_INCOMPLETE")
    assert len(f["evidence"]) == (1 if counted_once else 2)
    assert f["evidence"][0]["field"] == "officer"
    assert f["points"] == 8


def test_owner_counted_when_the_matching_officer_is_verified():
    director = {**officer(idv=DONE), "name": "SMITH, John"}
    f = flag(run([director], [psc("Mr John Smith")]), "IDV_INCOMPLETE")
    assert [e["field"] for e in f["evidence"]] == ["ownership"]


def test_mixed_wording():
    people = [officer("a", idv=OVERDUE), officer("b", idv=OVERDUE)]
    f = flag(run(people, [psc("Ms Jane Doe")]), "IDV_INCOMPLETE")
    assert clause(f) == "identity verification of 2 directors and an owner is past its due date"
    f = flag(run([officer("a", idv=OVERDUE)], [psc("Ms Jane Doe"), psc("Mr Ali Khan")]), "IDV_INCOMPLETE")
    assert clause(f) == "identity verification of a director and 2 owners is past its due date"
    f = flag(run([officer(idv=OVERDUE)]), "IDV_INCOMPLETE")
    assert clause(f) == "a director's identity verification is past its due date"


@pytest.mark.parametrize("a, b, same", [
    ("SMITH, John David", "Mr John David Smith", True),
    ("SMITH, John, Dr", "Dr. John Smith", True),
    ("SMITH, John", "Mr John Smyth", False),
    ("", "", False),
])
def test_same_person_names(a, b, same):
    assert rules.same_person({"name": a}, {"name": b}) is same
