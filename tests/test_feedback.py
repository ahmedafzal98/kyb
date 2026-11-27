"""Round 5: answers from the report page (POST /v1/feedback and `main.py feedback stats`)."""
import logging
import sqlite3
import sys

import pytest
from fastapi.testclient import TestClient

import main
from kyb import api
from kyb.apikeys import KeyStore
from kyb.feedback import FeedbackStore, clean

SETTINGS = {"requests_per_minute": 3, "cors_origins": ["http://localhost:3000"], "feedback_per_minute": 4}


@pytest.fixture
def setup(tmp_path):
    keys = KeyStore(tmp_path / "keys.sqlite3")
    key = keys.create("website")
    store = FeedbackStore(tmp_path / "feedback.sqlite3", today=lambda: "2026-11-27")

    class Clock:
        now = 1000.0
        def __call__(self): return self.now

    clock = Clock()
    app = api.create_app(client_factory=lambda use_cache=True: None, key_store=keys, settings=SETTINGS,
                         clock=clock, feedback_store=store)
    return TestClient(app), key, store, clock


def post(setup, body, key="valid"):
    client, real_key, *_ = setup
    headers = {} if key is None else {"X-API-Key": real_key if key == "valid" else key}
    return client.post("/v1/feedback", json=body, headers=headers)


def rows(store):
    with sqlite3.connect(store.path) as db:
        db.row_factory = sqlite3.Row
        return [dict(r) for r in db.execute("SELECT * FROM feedback ORDER BY id")]


def test_saves_only_the_allowed_fields(setup):
    _, _, store, _ = setup
    r = post(setup, {"kind": "purpose", "answer": "credit", "company_type": "ltd", "risk_level": "Medium"})
    assert r.status_code == 201 and r.json() == {"saved": True}
    r = post(setup, {"kind": "useful_comment", "answer": "no", "comment": "  Too long to read  "})
    assert r.status_code == 201
    assert rows(store) == [
        {"id": 1, "kind": "purpose", "answer": "credit", "comment": None, "company_type": "ltd",
         "risk_level": "Medium", "date": "2026-11-27"},
        {"id": 2, "kind": "useful_comment", "answer": "no", "comment": "Too long to read",
         "company_type": None, "risk_level": None, "date": "2026-11-27"},
    ]
    with sqlite3.connect(store.path) as db:
        columns = [c[1] for c in db.execute("PRAGMA table_info(feedback)")]
    assert columns == ["id", "kind", "answer", "comment", "company_type", "risk_level", "date"]


@pytest.mark.parametrize("body", [
    {"kind": "purpose", "answer": "credit", "company_number": "00445790"},  # no company numbers
    {"kind": "purpose", "answer": "credit", "ip": "1.2.3.4"},
    {"kind": "purpose", "answer": "credit", "name": "Jane"},
    {"kind": "other", "answer": "credit"},
    {"kind": "purpose", "answer": "yes"},
    {"kind": "useful", "answer": "maybe"},
    {"kind": "useful", "answer": "yes", "comment": "a comment belongs to useful_comment"},
    {"kind": "useful_comment", "answer": "yes"},
    {"kind": "useful_comment", "answer": "yes", "comment": "   "},
    {"kind": "useful_comment", "answer": "yes", "comment": "x" * 301},
    {"kind": "purpose", "answer": "credit", "risk_level": "Severe"},
    {"kind": "purpose", "answer": "credit", "company_type": "Ltd; DROP TABLE"},
    {"answer": "credit"},
])
def test_rejects_anything_else(setup, body):
    r = post(setup, body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"
    assert not setup[2].path.exists() or rows(setup[2]) == []


def test_comment_of_300_characters_is_allowed():
    assert clean("useful_comment", "yes", "x" * 300)["comment"] == "x" * 300


@pytest.mark.parametrize("key, status", [(None, 401), ("kyb_wrong", 401)])
def test_needs_the_api_key(setup, key, status):
    r = post(setup, {"kind": "useful", "answer": "yes"}, key=key)
    assert r.status_code == status and r.json()["error"]["code"] == "unauthorized"


def test_rate_limited_apart_from_reports(setup):
    client, key, _, clock = setup
    for _ in range(4):
        assert post(setup, {"kind": "useful", "answer": "yes"}).status_code == 201
    r = post(setup, {"kind": "useful", "answer": "yes"})
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert "Retry-After" in r.headers
    # The report and search limit is not used up by feedback
    r = client.get("/v1/companies/!!/report", headers={"X-API-Key": key})
    assert r.json()["error"]["code"] == "invalid_company_number"  # past the key check, not 429
    clock.now += 61
    assert post(setup, {"kind": "useful", "answer": "yes"}).status_code == 201


def test_the_comment_is_not_logged(setup, caplog):
    with caplog.at_level(logging.INFO, logger="kyb.api"):
        post(setup, {"kind": "useful_comment", "answer": "yes", "comment": "secret words"})
    assert "secret words" not in caplog.text
    assert "/v1/feedback" in caplog.text


def test_stats_counts_every_answer(tmp_path):
    store = FeedbackStore(tmp_path / "f.sqlite3")
    for kind, answer, comment in [("purpose", "credit", None), ("purpose", "credit", None),
                                  ("useful", "yes", None), ("useful_comment", "yes", "Good")]:
        store.add(kind=kind, answer=answer, comment=comment)
    stats = {(r["kind"], r["answer"]): r["count"] for r in store.stats()}
    assert stats[("purpose", "credit")] == 2
    assert stats[("purpose", "other")] == 0
    assert stats[("useful", "yes")] == 1 and stats[("useful", "no")] == 0
    assert stats[("useful_comment", "yes")] == 1


def test_feedback_stats_command(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KYB_DATA_DIR", str(tmp_path))
    FeedbackStore().add(kind="useful", answer="no")
    monkeypatch.setattr(sys, "argv", ["main.py", "feedback", "stats"])
    assert main.main() == 0
    out = capsys.readouterr().out
    assert "Was this report useful?" in out and "Why are you checking this company?" in out
    assert [line.split() for line in out.splitlines() if line.strip().startswith(("yes", "no"))][:2] == [
        ["yes", "0"], ["no", "1"]]
    assert (tmp_path / "feedback.sqlite3").exists()
