"""Round 6: the waitlist (POST /v1/waitlist and `main.py waitlist list|delete`)."""
import logging
import sqlite3
import sys

import pytest
from fastapi.testclient import TestClient

import main
from kyb import api
from kyb.apikeys import KeyStore
from kyb.feedback import FeedbackStore
from kyb.waitlist import WaitlistStore, normalise_email

SETTINGS = {"requests_per_minute": 3, "cors_origins": ["http://localhost:3000"], "waitlist_per_minute": 3}
SIGNUP = {"email": "Jane.Doe@Example.co.uk", "interest": "monitoring", "consent": True}


@pytest.fixture
def setup(tmp_path):
    keys = KeyStore(tmp_path / "keys.sqlite3")
    key = keys.create("website")
    store = WaitlistStore(tmp_path / "waitlist.sqlite3", today=lambda: "2026-11-27")

    class Clock:
        now = 1000.0
        def __call__(self): return self.now

    clock = Clock()
    app = api.create_app(client_factory=lambda use_cache=True: None, key_store=keys, settings=SETTINGS,
                         clock=clock, feedback_store=FeedbackStore(tmp_path / "f.sqlite3"), waitlist_store=store)
    return TestClient(app), key, store, clock


def post(setup, body, key="valid"):
    client, real_key, *_ = setup
    headers = {} if key is None else {"X-API-Key": real_key if key == "valid" else key}
    return client.post("/v1/waitlist", json=body, headers=headers)


def test_saves_email_interest_and_date_only(setup):
    _, _, store, _ = setup
    r = post(setup, SIGNUP)
    assert r.status_code == 201 and r.json() == {"saved": True}
    assert store.list() == [{"email": "jane.doe@example.co.uk", "interest": "monitoring", "date": "2026-11-27"}]
    with sqlite3.connect(store.path) as db:
        assert [c[1] for c in db.execute("PRAGMA table_info(waitlist)")] == ["email", "interest", "date"]


def test_the_same_address_twice_is_one_row(setup):
    post(setup, SIGNUP)
    post(setup, {**SIGNUP, "email": "jane.doe@example.co.uk ", "interest": "api"})
    assert [(r["email"], r["interest"]) for r in setup[2].list()] == [("jane.doe@example.co.uk", "api")]


@pytest.mark.parametrize("body", [
    {**SIGNUP, "consent": False},
    {k: v for k, v in SIGNUP.items() if k != "consent"},
    {**SIGNUP, "interest": "newsletter"},
    {**SIGNUP, "company_number": "00445790"},
    {**SIGNUP, "name": "Jane"},
    {**SIGNUP, "email": "not-an-email"},
    {**SIGNUP, "email": "a@b"},
    {**SIGNUP, "email": "two@@example.com"},
    {**SIGNUP, "email": "spa ce@example.com"},
    {**SIGNUP, "email": "a" * 250 + "@example.com"},
    {**SIGNUP, "email": ""},
])
def test_rejects_invalid_signups(setup, body):
    r = post(setup, body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_request"
    assert setup[2].list() == []


def test_needs_the_api_key(setup):
    assert post(setup, SIGNUP, key=None).status_code == 401


def test_rate_limited(setup):
    _, _, _, clock = setup
    for i in range(3):
        assert post(setup, {**SIGNUP, "email": f"p{i}@example.com"}).status_code == 201
    r = post(setup, {**SIGNUP, "email": "late@example.com"})
    assert r.status_code == 429 and "Retry-After" in r.headers
    clock.now += 61
    assert post(setup, {**SIGNUP, "email": "late@example.com"}).status_code == 201


def test_the_email_is_never_logged(setup, caplog):
    with caplog.at_level(logging.DEBUG):
        post(setup, SIGNUP)
        post(setup, {**SIGNUP, "email": "bad address@example.com"})
    text = caplog.text.lower()
    assert "/v1/waitlist" in text
    assert "jane.doe" not in text and "bad address" not in text and "example" not in text


@pytest.mark.parametrize("value, ok", [
    ("name@example.com", True), ("first.last+tag@sub.example.co.uk", True),
    ("name@localhost", False), ("@example.com", False), ("name@", False), ("name@.com", False),
])
def test_email_check(value, ok):
    if ok:
        assert normalise_email(value) == value.lower()
    else:
        with pytest.raises(ValueError):
            normalise_email(value)


def run(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["main.py", *args])
    return main.main()


def test_cli_list_delete_and_count(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KYB_DATA_DIR", str(tmp_path))
    store = WaitlistStore()
    store.add("one@example.com", "bulk")
    store.add("two@example.com", "api")

    assert run(monkeypatch, "waitlist", "list") == 0
    out = capsys.readouterr().out
    assert "one@example.com | bulk" in out and "2 on the waitlist" in out

    assert run(monkeypatch, "waitlist", "delete", " ONE@example.com ") == 0
    assert "Deleted" in capsys.readouterr().out
    assert [r["email"] for r in store.list()] == ["two@example.com"]
    assert run(monkeypatch, "waitlist", "delete", "one@example.com") == 1
    assert run(monkeypatch, "waitlist", "delete") == 1
    capsys.readouterr()

    assert run(monkeypatch, "feedback", "stats") == 0
    out = capsys.readouterr().out
    assert "Waitlist: 1 email addresses" in out
    assert [line.split() for line in out.splitlines() if line.strip().startswith(("monitoring", "bulk", "api"))] == [
        ["monitoring", "0"], ["bulk", "0"], ["api", "1"]]
