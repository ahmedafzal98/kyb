"""Email alerts for a new waitlist sign-up or feedback answer (kyb/alerts.py)."""
import logging
import smtplib

import pytest
from fastapi.testclient import TestClient

from kyb import alerts, api
from kyb.apikeys import KeyStore
from kyb.feedback import FeedbackStore
from kyb.waitlist import WaitlistStore

SETTINGS = {"requests_per_minute": 30, "cors_origins": [], "waitlist_per_minute": 30, "feedback_per_minute": 30}
SIGNUP = {"email": "jane.visitor@example.co.uk", "interest": "api", "consent": True}
FEEDBACK = {"kind": "useful_comment", "answer": "yes", "comment": "Very clear"}
PASSWORD = "s3cret-pass-word"


class FakeSMTP:
    sent: list = []
    logins: list = []
    fail = False

    def __init__(self, host, port, timeout=None):
        self.host, self.port = host, port

    def __enter__(self): return self
    def __exit__(self, *a): return False
    def starttls(self): pass

    def login(self, user, password):
        FakeSMTP.logins.append((user, password))

    def send_message(self, message):
        if FakeSMTP.fail:
            raise smtplib.SMTPAuthenticationError(535, b"bad login for hello@gelvo.co.uk " + PASSWORD.encode())
        FakeSMTP.sent.append(message)


@pytest.fixture
def client(tmp_path, monkeypatch):
    FakeSMTP.sent, FakeSMTP.logins, FakeSMTP.fail = [], [], False
    monkeypatch.setattr(alerts.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(alerts.smtplib, "SMTP_SSL", FakeSMTP)
    keys = KeyStore(tmp_path / "keys.sqlite3")
    key = keys.create("website")
    app = api.create_app(client_factory=lambda use_cache=True: None, key_store=keys, settings=SETTINGS,
                         feedback_store=FeedbackStore(tmp_path / "f.sqlite3"),
                         waitlist_store=WaitlistStore(tmp_path / "w.sqlite3"))
    test_client = TestClient(app)
    test_client.headers["X-API-Key"] = key
    return test_client


@pytest.fixture
def configured(monkeypatch):
    for name, value in {"KYB_ALERT_SMTP_HOST": "smtp.example.com", "KYB_ALERT_SMTP_PORT": "587",
                        "KYB_ALERT_SMTP_USER": "mailer", "KYB_ALERT_SMTP_PASSWORD": PASSWORD,
                        "KYB_ALERT_TO": "hello@gelvo.co.uk", "KYB_ALERT_FROM": "alerts@gelvo.co.uk"}.items():
        monkeypatch.setenv(name, value)


def test_waitlist_signup_sends_one_plain_text_alert(client, configured):
    assert client.post("/v1/waitlist", json=SIGNUP).status_code == 201
    [message] = FakeSMTP.sent
    assert message["To"] == "hello@gelvo.co.uk" and message["From"] == "alerts@gelvo.co.uk"
    assert message.get_content_type() == "text/plain"
    body = message.get_content()
    assert "Interest: api" in body and "jane.visitor@example.co.uk" in body and "Time: " in body
    assert FakeSMTP.logins == [("mailer", PASSWORD)]


def test_feedback_alert_has_the_answer_and_comment_but_no_email_line(client, configured):
    assert client.post("/v1/feedback", json=FEEDBACK).status_code == 201
    [message] = FakeSMTP.sent
    body = message.get_content()
    assert "Answer: yes" in body and "Comment: Very clear" in body and "Email:" not in body


def test_nothing_is_sent_when_the_settings_are_missing(client, monkeypatch):
    assert client.post("/v1/waitlist", json=SIGNUP).status_code == 201
    assert client.post("/v1/feedback", json=FEEDBACK).status_code == 201
    assert FakeSMTP.sent == []
    monkeypatch.setenv("KYB_ALERT_SMTP_HOST", "smtp.example.com")   # host alone is not enough
    assert alerts.settings() is None


def test_a_mail_error_never_breaks_the_request_or_leaks_into_the_log(client, configured, caplog):
    FakeSMTP.fail = True
    with caplog.at_level(logging.DEBUG):
        assert client.post("/v1/waitlist", json=SIGNUP).status_code == 201
        assert client.post("/v1/feedback", json=FEEDBACK).status_code == 201
    text = caplog.text
    assert "alert failed: SMTPAuthenticationError" in text
    assert PASSWORD not in text and "jane.visitor" not in text and "gelvo.co.uk" not in text


def test_no_alert_for_a_request_that_was_not_saved(client, configured):
    assert client.post("/v1/waitlist", json={**SIGNUP, "consent": False}).status_code == 422
    assert client.post("/v1/waitlist", json={**SIGNUP, "email": "not-an-email"}).status_code == 422
    assert client.post("/v1/feedback", json={"kind": "nonsense", "answer": "yes"}).status_code == 422
    assert FakeSMTP.sent == []


def test_port_465_uses_ssl_and_a_bad_port_falls_back(configured, monkeypatch):
    monkeypatch.setenv("KYB_ALERT_SMTP_PORT", "abc")
    assert alerts.settings()["port"] == 587
    used = []
    monkeypatch.setattr(alerts.smtplib, "SMTP_SSL", lambda *a, **k: used.append("ssl") or FakeSMTP(*a, **k))
    monkeypatch.setenv("KYB_ALERT_SMTP_PORT", "465")
    FakeSMTP.sent = []
    alerts.waitlist_alert("a@b.co", "api")
    assert used == ["ssl"] and len(FakeSMTP.sent) == 1
