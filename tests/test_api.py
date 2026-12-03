"""Tests for the web API. FastAPI's TestClient and a fake engine client; no live calls."""
import json
import logging

import pytest
from fastapi.testclient import TestClient

from kyb import api
from kyb.apikeys import KeyStore, key_hash
from kyb.client import CompaniesHouseError, RateLimitError

PERSON = "Ivana Testperson"
SETTINGS = {"requests_per_minute": 3, "cors_origins": ["http://localhost:3000"]}


class EngineClient:
    """A fake Companies House client. Company 00000404 does not exist; 00000429 and
    00000502 make Companies House fail."""
    def search_disqualified_officers(self, name, limit=20): return []
    def get_disqualified_officer(self, officer_id): return None


    def __init__(self, use_cache):
        self.use_cache, self.call_count, self.cache_hits = use_cache, 5, 0 if not use_cache else 3

    def _fail(self, number):
        if number == "00000429":
            raise RateLimitError(42)
        if number == "00000502":
            raise CompaniesHouseError(f"API error [/company/{number}]: 500 secret-detail {PERSON}")

    def get_company(self, number):
        self._fail(number)
        if number == "00000404":
            return None
        return {"company_number": number, "company_name": "TEST TRADING LTD", "company_status": "active",
                "date_of_creation": "2010-01-01"}

    def get_officers(self, number):
        return [{"name": PERSON, "officer_role": "director"}]

    def get_pscs(self, number):
        return [{"kind": "individual-person-with-significant-control", "name": PERSON}]

    def get_psc_statements(self, number): return []
    def get_exemptions(self, number): return None
    def get_filing_history_page(self, number, categories, start, per_page=100): return None

    def search_companies(self, query, limit=10):
        if query == "fail":
            raise CompaniesHouseError("boom")
        return [{"title": "TESCO PLC", "company_number": "00445790", "company_status": "active",
                 "date_of_creation": "1947-11-27", "address_snippet": "Tesco House, Welwyn Garden City"}]


@pytest.fixture
def setup(tmp_path):
    store = KeyStore(tmp_path / "keys.sqlite3")
    key = store.create("acme")
    made = []

    def factory(use_cache=True):
        made.append(use_cache)
        return EngineClient(use_cache)

    class Clock:
        now = 1000.0
        def __call__(self): return self.now

    clock = Clock()
    app = api.create_app(client_factory=factory, key_store=store, settings=SETTINGS, clock=clock)
    return TestClient(app), key, made, store, clock


def get(setup, path, key="valid"):
    client, real_key, *_ = setup
    headers = {} if key is None else {"X-API-Key": real_key if key == "valid" else key}
    return client.get(path, headers=headers)


def assert_error(response, status, code):
    assert response.status_code == status
    body = response.json()
    assert set(body) == {"error"} and set(body["error"]) == {"code", "message"}
    assert body["error"]["code"] == code


# ---------- Access ----------

def test_health_needs_no_key(setup):
    response = get(setup, "/health", key=None)
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "sanctions_list": {
        "available": False, "published_on": None, "age_days": None, "downloaded_at": None}}


def test_missing_key(setup):
    assert_error(get(setup, "/v1/companies/00000001/report", key=None), 401, "unauthorized")


def test_wrong_key(setup):
    assert_error(get(setup, "/v1/companies/00000001/report", key="kyb_wrong"), 401, "unauthorized")
    assert_error(get(setup, "/v1/search?q=tesco", key="not-even-a-kyb-key"), 401, "unauthorized")


def test_valid_key_and_report(setup):
    response = get(setup, "/v1/companies/1/report")
    assert response.status_code == 200
    report = response.json()
    assert report["company"]["company_number"] == "00000001"     # short numbers are padded
    assert report["risk"]["level"] in ("Low", "Medium", "High")
    assert setup[2] == [True]


def test_refresh_skips_the_cache(setup):
    get(setup, "/v1/companies/00000001/report?refresh=true")
    get(setup, "/v1/companies/00000001/report")
    assert setup[2] == [False, True]


@pytest.mark.parametrize("number", ["123456789", "ABC", "12-34", "00000000"])
def test_invalid_company_number(setup, number):
    assert_error(get(setup, f"/v1/companies/{number}/report"), 422, "invalid_company_number")


def test_not_found(setup):
    assert_error(get(setup, "/v1/companies/00000404/report"), 404, "company_not_found")


def test_companies_house_rate_limit(setup):
    response = get(setup, "/v1/companies/00000429/report")
    assert_error(response, 503, "companies_house_rate_limited")
    assert response.headers["Retry-After"] == "42"
    assert response.json()["error"]["message"] == (
        "Companies House rate limit reached, try again in 42 seconds")


def test_other_companies_house_errors_hide_details(setup):
    response = get(setup, "/v1/companies/00000502/report")
    assert_error(response, 502, "companies_house_error")
    assert "secret-detail" not in response.text and PERSON not in response.text


def test_per_key_limit(setup):
    client, key, made, store, clock = setup
    for _ in range(3):
        assert get(setup, "/v1/companies/00000001/report").status_code == 200
    response = get(setup, "/v1/companies/00000001/report")
    assert_error(response, 429, "rate_limited")
    assert response.headers["Retry-After"] == "60"
    # another key has its own limit, and the first key recovers after a minute
    other = store.create("other")
    assert get(setup, "/v1/companies/00000001/report", key=other).status_code == 200
    clock.now += 60
    assert get(setup, "/v1/companies/00000001/report").status_code == 200


def test_search(setup):
    response = get(setup, "/v1/search?q=tesco")
    assert response.status_code == 200
    assert response.json() == {"results": [{
        "company_number": "00445790", "name": "TESCO PLC", "status": "active",
        "created": "1947-11-27", "address": "Tesco House, Welwyn Garden City"}]}


@pytest.mark.parametrize("path, status, code", [
    ("/v1/search", 422, "invalid_request"), ("/v1/search?q=a", 422, "invalid_request"),
    ("/v1/search?q=fail", 502, "companies_house_error"), ("/v1/nothing", 404, "not_found"),
])
def test_error_json_shape(setup, path, status, code):
    assert_error(get(setup, path), status, code)


def test_unexpected_errors_hide_the_stack_trace(tmp_path):
    store = KeyStore(tmp_path / "k.sqlite3")
    key = store.create("acme")

    def broken(use_cache=True):
        raise ZeroDivisionError("internal detail")

    client = TestClient(api.create_app(client_factory=broken, key_store=store, settings=SETTINGS),
                        raise_server_exceptions=False)
    response = client.get("/v1/companies/00000001/report", headers={"X-API-Key": key})
    assert_error(response, 500, "internal_error")
    assert "internal detail" not in response.text and "Traceback" not in response.text


def test_not_configured(tmp_path):
    store = KeyStore(tmp_path / "k.sqlite3")
    key = store.create("acme")

    def no_settings(use_cache=True):
        raise RuntimeError("COMPANIES_HOUSE_API_KEY is not set")

    client = TestClient(api.create_app(client_factory=no_settings, key_store=store, settings=SETTINGS))
    response = client.get("/v1/companies/00000001/report", headers={"X-API-Key": key})
    assert_error(response, 503, "not_configured")
    assert "COMPANIES_HOUSE_API_KEY" not in response.text


def test_cors_allows_only_the_configured_origin(setup):
    client = setup[0]
    allowed = client.get("/health", headers={"Origin": "http://localhost:3000"})
    other = client.get("/health", headers={"Origin": "https://evil.example"})
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in other.headers


def test_docs_declare_the_api_key_so_authorize_works(setup):
    schema = setup[0].get("/openapi.json").json()
    assert schema["components"]["securitySchemes"]["APIKeyHeader"] == {
        "type": "apiKey", "in": "header", "name": "X-API-Key",
        "description": "Your KYB API key (create one with `main.py apikey create NAME`)"}
    paths = schema["paths"]
    assert paths["/v1/companies/{company_number}/report"]["get"]["security"] == [{"APIKeyHeader": []}]
    assert paths["/v1/search"]["get"]["security"] == [{"APIKeyHeader": []}]
    assert "security" not in paths["/health"]["get"]


def test_docs_are_available(setup):
    assert setup[0].get("/docs").status_code == 200
    assert "/v1/companies/{company_number}/report" in setup[0].get("/openapi.json").json()["paths"]


# ---------- Keys and logs ----------

def test_key_is_stored_only_as_a_hash(setup):
    _, key, _, store, _ = setup
    raw = store.path.read_bytes()
    assert key.encode() not in raw
    assert key_hash(key).encode() in raw
    assert store.list()[0]["name"] == "acme" and set(store.list()[0]) == {"name", "created_at"}
    assert store.path.stat().st_mode & 0o077 == 0


def test_key_store_names_are_unique_and_can_be_deleted(tmp_path):
    store = KeyStore(tmp_path / "k.sqlite3")
    key = store.create("a")
    with pytest.raises(ValueError):
        store.create("a")
    assert store.delete("a") and store.verify(key) is None and not store.delete("a")


def test_logs_have_no_key_no_names_and_no_search_text(setup, caplog):
    caplog.set_level(logging.INFO, logger="kyb.api")
    get(setup, "/v1/companies/00000001/report")
    get(setup, f"/v1/search?q={PERSON.replace(' ', '+')}")
    get(setup, "/v1/companies/00000001/report", key="kyb_wrong-key-value")
    text = caplog.text
    assert setup[1] not in text and "kyb_wrong-key-value" not in text
    assert PERSON not in text and "Testperson" not in text
    entries = [json.loads(r.getMessage()) for r in caplog.records if r.name == "kyb.api"]
    report = entries[0]
    assert report == {"endpoint": "/v1/companies/{company_number}/report", "status": 200,
                      "duration_ms": report["duration_ms"], "key": "acme",
                      "company_number": "00000001", "api_calls": 5, "cache_hits": 3}
    assert entries[1]["endpoint"] == "/v1/search" and "q" not in entries[1]
    assert entries[2]["status"] == 401 and "key" not in entries[2]


def test_apikey_commands(monkeypatch, capsys, tmp_path):
    import main
    monkeypatch.setattr("sys.argv", ["main.py", "apikey", "create", "acme"])
    assert main.main() == 0
    key = capsys.readouterr().out.strip().splitlines()[-1]
    assert key.startswith("kyb_")
    monkeypatch.setattr("sys.argv", ["main.py", "apikey", "list"])
    main.main()
    listed = capsys.readouterr().out
    assert "acme" in listed and key not in listed
    monkeypatch.setattr("sys.argv", ["main.py", "apikey", "delete", "acme"])
    assert main.main() == 0
