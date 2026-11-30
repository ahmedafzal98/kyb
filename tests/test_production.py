"""Round 10: config from environment variables, production mode, the cleanup job."""
import json
import re
import sqlite3
import sys
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from kyb import api, retention, runtime
from kyb.apikeys import KeyStore
from kyb.cache import ResponseCache
from kyb.feedback import FeedbackStore
from kyb.waitlist import WaitlistStore

ROOT = Path(__file__).resolve().parent.parent
SETTINGS = {"requests_per_minute": 3}


def app_client(tmp_path, **kwargs):
    return TestClient(api.create_app(key_store=KeyStore(tmp_path / "keys.sqlite3"),
                                     settings=SETTINGS, **kwargs))


# ---------- Config from the environment ----------

def test_thresholds_hold_no_localhost():
    text = (ROOT / "data" / "thresholds.json").read_text()
    assert "localhost" not in text and "127.0.0.1" not in text
    assert "cors_origins" not in json.loads(text)["web_api"]


def test_cors_origins_default_to_the_local_website_only_outside_production(monkeypatch):
    assert runtime.cors_origins() == ["http://localhost:3000"]
    monkeypatch.setenv("KYB_ENV", "production")
    assert runtime.cors_origins() == []


def test_cors_origins_from_the_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("KYB_CORS_ORIGINS", " https://a.example/, https://b.example ,")
    assert runtime.cors_origins() == ["https://a.example", "https://b.example"]
    client = app_client(tmp_path)
    allowed = client.get("/health", headers={"Origin": "https://b.example"})
    assert allowed.headers.get("access-control-allow-origin") == "https://b.example"
    other = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert "access-control-allow-origin" not in other.headers


def test_api_host_and_port(monkeypatch):
    assert (runtime.api_host(), runtime.api_port()) == ("127.0.0.1", 8000)
    monkeypatch.setenv("KYB_API_HOST", "0.0.0.0")
    monkeypatch.setenv("KYB_API_PORT", "9001")
    assert (runtime.api_host(), runtime.api_port()) == ("0.0.0.0", 9001)
    for bad in ("abc", "0", "70000"):
        monkeypatch.setenv("KYB_API_PORT", bad)
        with pytest.raises(RuntimeError, match="KYB_API_PORT"):
            runtime.api_port()


def test_serve_uses_the_environment_and_flags_win(monkeypatch):
    calls = []
    monkeypatch.setattr(main, "serve_api", lambda host, port: calls.append((host, port)))
    monkeypatch.setenv("KYB_API_HOST", "0.0.0.0")
    monkeypatch.setenv("KYB_API_PORT", "9001")
    monkeypatch.setattr(sys, "argv", ["main.py", "serve"])
    assert main.main() == 0
    monkeypatch.setattr(sys, "argv", ["main.py", "serve", "--host", "127.0.0.1", "--port", "8080"])
    assert main.main() == 0
    assert calls == [("0.0.0.0", 9001), ("127.0.0.1", 8080)]


def env_example_names(path: Path) -> list[str]:
    return re.findall(r"^#? ?([A-Z][A-Z0-9_]+)=", path.read_text(), re.M)


def test_env_examples_list_every_variable_with_a_comment_and_no_real_values():
    code = "\n".join(p.read_text() for p in [*(ROOT / "kyb").glob("*.py"), ROOT / "main.py"])
    used = set(re.findall(r"""getenv\(\s*["']([A-Z0-9_]+)""", code))
    root = env_example_names(ROOT / ".env.example")
    assert used <= set(root), f"missing from .env.example: {used - set(root)}"
    web_code = "\n".join(p.read_text() for p in (ROOT / "web" / "src").rglob("*.ts*"))
    web_used = set(re.findall(r"process\.env\.([A-Z0-9_]+)", web_code)) - {"NODE_ENV", "NEXT_RUNTIME", "KYB_RETENTION_LIMITS"}
    web = env_example_names(ROOT / "web" / ".env.example")
    assert web_used <= set(web), f"missing from web/.env.example: {web_used - set(web)}"
    for path in (ROOT / ".env.example", ROOT / "web" / ".env.example"):
        lines = path.read_text().splitlines()
        for i, line in enumerate(lines):
            if re.match(r"^#? ?[A-Z][A-Z0-9_]+=", line):
                assert i > 0 and lines[i - 1].startswith("#"), f"{path.name}: no comment above {line}"
                value = line.split("=", 1)[1]
                assert not re.fullmatch(r"[0-9a-f-]{30,}|kyb_[A-Za-z0-9_-]{20,}", value), line


# ---------- Production mode ----------

def test_docs_are_on_locally(tmp_path):
    client = app_client(tmp_path, production=False)
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 200


def test_production_turns_off_the_docs_but_keeps_health(tmp_path, monkeypatch):
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "test-key")
    monkeypatch.setenv("KYB_ENV", "production")
    client = app_client(tmp_path)
    for path in ("/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"):
        assert client.get(path).status_code == 404, path
    health = client.get("/health")
    assert health.status_code == 200 and "sanctions_list" in health.json()


def test_production_refuses_to_start_without_the_secret(tmp_path, monkeypatch):
    monkeypatch.setenv("KYB_ENV", "production")
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", " ")
    with pytest.raises(RuntimeError, match="COMPANIES_HOUSE_API_KEY"):
        app_client(tmp_path)
    monkeypatch.setattr(sys, "argv", ["main.py", "serve"])
    monkeypatch.setattr(runtime, "load_env", lambda: None)
    assert main.main() == 1


def test_missing_secrets_only_matter_in_production(monkeypatch):
    monkeypatch.delenv("COMPANIES_HOUSE_API_KEY", raising=False)
    assert runtime.missing_secrets() == []
    runtime.check_production()
    monkeypatch.setenv("KYB_ENV", "Production")
    assert runtime.missing_secrets() == ["COMPANIES_HOUSE_API_KEY"]


# ---------- Retention and cleanup ----------

def test_months_before_handles_short_months():
    assert retention.months_before(date(2026, 11, 29), 24) == date(2024, 11, 29)
    assert retention.months_before(date(2026, 3, 31), 1) == date(2026, 2, 28)
    assert retention.months_before(date(2028, 3, 31), 1) == date(2028, 2, 29)
    assert retention.months_before(date(2026, 1, 15), 13) == date(2024, 12, 15)


def test_one_source_for_the_limits():
    limits = json.loads((ROOT / "data" / "retention.json").read_text())
    assert retention.load_retention() == limits
    assert {"cache_hours", "feedback_months", "waitlist_months", "server_log_days"} <= set(limits)
    site = (ROOT / "web" / "src" / "lib" / "site.ts").read_text()
    assert "data/retention.json" in site
    assert not re.search(r"(cacheHours|feedbackMonths|waitlistMonths|serverLogDays):\s*\d", site)
    assert '"cache_ttl_seconds"' not in (ROOT / "data" / "thresholds.json").read_text()


def stores(tmp_path, today):
    fb = FeedbackStore(tmp_path / "fb.sqlite3", today=lambda: today[0])
    wl = WaitlistStore(tmp_path / "wl.sqlite3", today=lambda: today[0])
    return fb, wl


def test_cleanup_deletes_only_what_is_older_than_the_limits(tmp_path):
    today = ["2024-11-28"]
    fb, wl = stores(tmp_path, today)
    fb.add(kind="useful", answer="yes")
    wl.add("old@example.com", "api")
    today[0] = "2024-11-29"
    fb.add(kind="useful", answer="no")
    wl.add("edge@example.com", "bulk")
    today[0] = "2026-11-01"
    fb.add(kind="purpose", answer="credit")
    wl.add("new@example.com", "monitoring")

    clock = [1000.0]
    cache = ResponseCache(tmp_path / "c.sqlite3", ttl_seconds=100, not_found_ttl_seconds=10,
                          clock=lambda: clock[0])
    cache.put("fresh", {"a": 1}, fetched_at=1000.0)
    cache.put("gone", None, fetched_at=1000.0)
    clock[0] = 1050.0

    removed = retention.cleanup(today=date(2026, 11, 29), feedback=fb, waitlist=wl, cache=cache)
    assert removed == {"feedback": 1, "waitlist": 1, "cache": 1}
    assert [r["email"] for r in wl.list()] == ["edge@example.com", "new@example.com"]
    assert sum(r["count"] for r in fb.stats()) == 2
    assert cache.get("fresh") is not None
    assert retention.cleanup(today=date(2026, 11, 29), feedback=fb, waitlist=wl, cache=cache) == \
        {"feedback": 0, "waitlist": 0, "cache": 0}


def test_cleanup_creates_nothing_when_there_is_no_data(tmp_path):
    fb, wl = stores(tmp_path, ["2026-01-01"])
    cache = ResponseCache(tmp_path / "c.sqlite3")
    assert retention.cleanup(feedback=fb, waitlist=wl, cache=cache) == {"feedback": 0, "waitlist": 0, "cache": 0}
    assert list(tmp_path.iterdir()) == []


def test_cleanup_command_prints_what_it_removed(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KYB_CACHE_DIR", str(tmp_path / "cache"))
    fb = FeedbackStore(today=lambda: "2000-01-01")
    fb.add(kind="useful", answer="yes")
    monkeypatch.setattr(sys, "argv", ["main.py", "cleanup"])
    assert main.main() == 0
    out = capsys.readouterr().out
    assert "Feedback older than 24 months: 1 removed" in out
    assert "Waitlist sign-ups older than 24 months: 0 removed" in out
    assert "Expired cache entries: 0 removed" in out


def test_the_cache_uses_the_retention_limit(monkeypatch):
    from kyb import service
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "test-key")
    client = service.create_client(use_cache=True)
    assert client.file_cache.ttl == retention.load_retention()["cache_hours"] * 3600
