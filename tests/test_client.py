"""Tests for the rate limiter, retries and file cache. Fake clock, fake responses, no sleeps."""
import json

import pytest
import requests

import main
from kyb import service
from kyb.cache import ResponseCache
from kyb.client import CompaniesHouseClient, CompaniesHouseError, RateLimitError
from kyb.ratelimit import RateLimiter

SETTINGS = {"max_requests": 10, "window_seconds": 300, "max_wait_seconds": 60,
            "retry_backoff_seconds": [1, 2, 4]}


class Clock:
    """A fake clock; sleeping moves it forward."""

    def __init__(self, now=1_000_000.0):
        self.now, self.sleeps = now, []

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds


class Response:
    def __init__(self, status=200, body=None, headers=None):
        self.status_code, self.headers = status, headers or {}
        self.ok = status < 400
        self._body = {"ok": True} if body is None else body
        self.text = json.dumps(self._body)

    def json(self):
        return self._body


class Session:
    """Returns the given responses in order; an exception instance is raised instead."""

    def __init__(self, *responses):
        self.responses, self.calls = list(responses), 0

    def get(self, url, params=None, timeout=None):
        self.calls += 1
        item = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if isinstance(item, Exception):
            raise item
        return item


def make_client(*responses, clock=None, cache=None, settings=None, limiter=None):
    clock = clock or Clock()
    settings = settings or SETTINGS
    limiter = limiter if limiter is not None else RateLimiter(settings["max_requests"], settings["window_seconds"], clock)
    client = CompaniesHouseClient("test-key", "https://example.invalid", limiter=limiter,
                                  cache=cache, settings=settings, sleep=clock.sleep, clock=clock)
    client.session = Session(*responses)
    return client, clock


# ---------- Rate limiter ----------

SMALL = {**SETTINGS, "max_requests": 3, "max_wait_seconds": 1000}


def test_limiter_waits_when_the_window_is_full():
    client, clock = make_client(Response(), settings=SMALL)
    for n in range(4):
        client._get(f"/company/{n}")
    assert clock.sleeps == [300]          # the 4th request waited for the 1st to leave the window
    assert client.call_count == 4


def test_limiter_sliding_window():
    clock = Clock()
    limiter = RateLimiter(2, 300, clock)
    limiter.record(); clock.now += 100; limiter.record()
    assert limiter.wait_time() == 200
    clock.now += 200
    assert limiter.wait_time() == 0 and len(limiter) == 1


def test_limiter_stops_instead_of_waiting_too_long():
    client, clock = make_client(Response(), settings={**SMALL, "max_wait_seconds": 60})
    for n in range(3):
        client._get(f"/company/{n}")
    with pytest.raises(RateLimitError, match="rate limit reached, try again in 300 seconds"):
        client._get("/company/x")
    assert clock.sleeps == [] and client.call_count == 3


def test_limiter_is_shared_by_clients():
    clock = Clock()
    limiter = RateLimiter(2, 300, clock)
    first, _ = make_client(Response(), clock=clock, limiter=limiter)
    second, _ = make_client(Response(), clock=clock, limiter=limiter,
                            settings={**SETTINGS, "max_wait_seconds": 1000})
    first._get("/a"); first._get("/b")
    second._get("/c")
    assert clock.sleeps == [300]


# ---------- Retries ----------

def test_429_respects_retry_after():
    client, clock = make_client(Response(429, headers={"Retry-After": "7"}), Response(body={"x": 1}))
    assert client._get("/company/1") == {"x": 1}
    assert clock.sleeps == [7] and client.call_count == 2


def test_429_with_http_date_retry_after_is_understood():
    client, clock = make_client(
        Response(429, headers={"Retry-After": "Wed, 21 Oct 2015 07:28:00 GMT"}), Response())
    client._get("/company/1")
    assert clock.sleeps == []   # a date in the past means "retry now"


def test_429_without_retry_after_waits_for_the_window():
    client, clock = make_client(Response(), Response(429), Response(), settings=SMALL)
    client._get("/a")
    clock.now += 100
    client._get("/b")
    assert clock.sleeps == [200]   # until the first request leaves the window


def test_429_that_would_wait_too_long_raises_a_clear_error():
    client, clock = make_client(Response(429, headers={"Retry-After": "120"}))
    with pytest.raises(RateLimitError, match="try again in 120 seconds"):
        client._get("/a")
    assert clock.sleeps == []


@pytest.mark.parametrize("status", [500, 502, 503, 504])
def test_5xx_retries_then_succeeds(status):
    client, clock = make_client(Response(status), Response(status), Response(body={"x": 1}))
    assert client._get("/a") == {"x": 1}
    assert clock.sleeps == [1, 2] and client.call_count == 3


def test_5xx_retries_then_fails():
    client, clock = make_client(Response(503))
    with pytest.raises(CompaniesHouseError, match=r"503 after 3 retries"):
        client._get("/a")
    assert clock.sleeps == [1, 2, 4] and client.call_count == 4


@pytest.mark.parametrize("error", [requests.Timeout("slow"), requests.ConnectionError("down")])
def test_network_errors_are_retried(error):
    client, clock = make_client(error, Response(body={"x": 1}))
    assert client._get("/a") == {"x": 1}
    assert clock.sleeps == [1]


def test_network_errors_fail_after_the_last_retry():
    client, clock = make_client(requests.Timeout("slow"))
    with pytest.raises(CompaniesHouseError, match="after 3 retries"):
        client._get("/a")
    assert client.call_count == 4


def test_401_is_not_retried():
    client, clock = make_client(Response(401, body={"error": "Invalid Authorization"}))
    with pytest.raises(CompaniesHouseError, match="401"):
        client._get("/a")
    assert client.call_count == 1 and clock.sleeps == []


def test_404_is_not_retried_and_means_not_found():
    client, clock = make_client(Response(404))
    assert client._get("/a") is None
    assert client.call_count == 1 and clock.sleeps == []


def test_error_messages_never_contain_the_api_key():
    client, _ = make_client(Response(500))
    with pytest.raises(CompaniesHouseError) as error:
        client._get("/a")
    assert "test-key" not in str(error.value)


# ---------- File cache ----------

def make_cache(tmp_path, clock):
    return ResponseCache(tmp_path / "c.sqlite3", ttl_seconds=86400, not_found_ttl_seconds=3600,
                         clock=clock)


def test_cache_hit_needs_no_request(tmp_path):
    clock = Clock()
    first, _ = make_client(Response(body={"x": 1}), clock=clock, cache=make_cache(tmp_path, clock))
    assert first._get("/company/1") == {"x": 1}
    clock.now += 600
    second, _ = make_client(Response(500), clock=clock, cache=make_cache(tmp_path, clock))
    assert second._get("/company/1") == {"x": 1}
    assert (second.call_count, second.cache_hits) == (0, 1)
    source = second.data_source()
    assert source["cached_responses"] == 1 and source["api_requests"] == 0
    assert source["oldest_fetched_at"] == first.data_source()["oldest_fetched_at"]


def test_cache_key_includes_parameters(tmp_path):
    clock = Clock()
    client, _ = make_client(Response(), clock=clock, cache=make_cache(tmp_path, clock))
    client._get("/a", {"start_index": 0}); client._get("/a", {"start_index": 50})
    assert client.call_count == 2


@pytest.mark.parametrize("status, ttl", [(200, 86400), (404, 3600)])
def test_cache_expiry(tmp_path, status, ttl):
    clock = Clock()
    cache = make_cache(tmp_path, clock)
    make_client(Response(status), clock=clock, cache=cache)[0]._get("/a")

    clock.now += ttl - 1
    still, _ = make_client(Response(), clock=clock, cache=cache)
    still._get("/a")
    assert still.call_count == 0

    clock.now += 2
    expired, _ = make_client(Response(), clock=clock, cache=cache)
    expired._get("/a")
    assert expired.call_count == 1


def test_errors_are_not_cached(tmp_path):
    clock = Clock()
    cache = make_cache(tmp_path, clock)
    with pytest.raises(CompaniesHouseError):
        make_client(Response(401), clock=clock, cache=cache)[0]._get("/a")
    retry, _ = make_client(Response(), clock=clock, cache=cache)
    retry._get("/a")
    assert retry.call_count == 1


class BrokenJson(Response):
    """A 200 whose body is not JSON (for example an error page from a proxy)."""

    def json(self):
        raise ValueError("Expecting value")


@pytest.mark.parametrize("failing, error", [
    (Response(429, headers={"Retry-After": "120"}), RateLimitError),   # rate limited, too long to wait
    (Response(503), CompaniesHouseError),                              # still failing after the retries
    (BrokenJson(), CompaniesHouseError),                               # not valid data
    (requests.Timeout("slow"), CompaniesHouseError),                   # no answer at all
])
def test_failures_are_never_cached_so_the_next_try_asks_again(tmp_path, failing, error):
    clock = Clock()
    cache = make_cache(tmp_path, clock)
    broken, _ = make_client(failing, clock=clock, cache=cache)
    with pytest.raises(error):
        broken._get("/a")
    assert cache.get(json.dumps(["/a", []])) is None   # nothing was saved for this request
    # A later check, with Companies House working again, makes a real request and gets real data
    retry, _ = make_client(Response(body={"x": 1}), clock=clock, cache=cache)
    assert retry._get("/a") == {"x": 1}
    assert retry.call_count == 1 and retry.cache_hits == 0


def test_the_failed_request_is_not_remembered_inside_one_client_either():
    client, _ = make_client(Response(401), Response(body={"x": 1}))
    with pytest.raises(CompaniesHouseError):
        client._get("/a")
    assert client._get("/a") == {"x": 1}


def test_cache_file_holds_no_api_key(tmp_path):
    clock = Clock()
    make_client(Response(body={"x": 1}), clock=clock, cache=make_cache(tmp_path, clock))[0]._get("/a")
    assert b"test-key" not in (tmp_path / "c.sqlite3").read_bytes()


def test_cache_file_is_private(tmp_path):
    clock = Clock()
    make_client(Response(), clock=clock, cache=make_cache(tmp_path, clock))[0]._get("/a")
    assert (tmp_path / "c.sqlite3").stat().st_mode & 0o077 == 0


def test_cache_clear(tmp_path):
    clock = Clock()
    cache = make_cache(tmp_path, clock)
    client, _ = make_client(Response(), clock=clock, cache=cache)
    client._get("/a"); client._get("/b")
    assert cache.clear() == 2
    assert not (tmp_path / "c.sqlite3").exists()
    assert cache.clear() == 0
    again, _ = make_client(Response(), clock=clock, cache=cache)
    again._get("/a")
    assert again.call_count == 1


def test_cache_clear_command(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KYB_CACHE_DIR", str(tmp_path))
    clock = Clock()
    client, _ = make_client(Response(), clock=clock, cache=ResponseCache(clock=clock))
    client._get("/a")
    monkeypatch.setattr("sys.argv", ["main.py", "cache", "clear"])
    assert main.main() == 0
    assert "Deleted the cache (1 responses)" in capsys.readouterr().out
    assert not any(tmp_path.iterdir())


# ---------- --no-cache ----------

@pytest.mark.parametrize("args, cached", [
    (["check", "1"], True), (["check", "1", "--no-cache"], False),
    (["golden"], True), (["golden", "--no-cache"], False),
])
def test_no_cache_option(monkeypatch, args, cached):
    seen = []

    def fake_create_client(use_cache=True):
        seen.append(use_cache)
        raise CompaniesHouseError("stop here")

    monkeypatch.setattr("main.create_client", fake_create_client)
    monkeypatch.setattr("main.load_golden", lambda: [
        {"company_number": "1", "name": "X", "group": "g", "expected_level": "Low", "reason": "r"}])
    monkeypatch.setattr("sys.argv", ["main.py", *args])
    main.main()
    assert seen == [cached]


def test_create_client_uses_the_file_cache_unless_told_not_to(monkeypatch, tmp_path):
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "test-key")
    monkeypatch.setenv("KYB_CACHE_DIR", str(tmp_path))
    assert service.create_client().file_cache.path.parent == tmp_path
    assert service.create_client(use_cache=False).file_cache is None


def test_an_empty_limiter_is_used_not_replaced():
    limiter = RateLimiter(1, 300, Clock())
    client, _ = make_client(Response(), limiter=limiter)
    assert client.limiter is limiter


def test_alphabetical_search_requests_are_cached(tmp_path):
    clock = Clock()
    sent = []

    class Recording(Session):
        def get(self, url, params=None, timeout=None):
            sent.append((url.removeprefix("https://example.invalid"), params))
            return super().get(url, params, timeout)

    client, _ = make_client(clock=clock, cache=make_cache(tmp_path, clock))
    client.session = Recording(Response(body={"items": [{"company_name": "TESCO PLC"}]}))
    assert client.alphabetical_search("tesco") == [{"company_name": "TESCO PLC"}]
    assert sent == [("/alphabetical-search/companies", {"q": "tesco", "items_per_page": 20})]
    again, _ = make_client(Response(500), clock=clock, cache=make_cache(tmp_path, clock))
    assert again.alphabetical_search("tesco") == [{"company_name": "TESCO PLC"}]
    assert (again.call_count, again.cache_hits) == (0, 1)
