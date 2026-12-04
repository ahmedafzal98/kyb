"""Companies House API client: rate limiting, retries and caching happen here, so every
caller gets them."""
import email.utils
import json
import math
import time
from datetime import datetime, timezone

import requests

from kyb.ratelimit import RateLimiter
from kyb.thresholds import load_thresholds

RETRY_STATUSES = (500, 502, 503, 504)


class CompaniesHouseError(Exception):
    """Raised when an API or network request fails."""


class RateLimitError(CompaniesHouseError):
    def __init__(self, seconds: float):
        self.retry_in = max(1, math.ceil(seconds))
        super().__init__(f"Companies House rate limit reached, try again in {self.retry_in} seconds")


def api_settings() -> dict:
    return load_thresholds()["api"]


_shared_limiter: RateLimiter | None = None


def shared_limiter() -> RateLimiter:
    """The limiter used by every client in this process."""
    global _shared_limiter
    if _shared_limiter is None:
        settings = api_settings()
        _shared_limiter = RateLimiter(settings["max_requests"], settings["window_seconds"])
    return _shared_limiter


def retry_after_seconds(response) -> float | None:
    """Read Retry-After as seconds or as an HTTP date. None if missing or unreadable."""
    value = (getattr(response, "headers", None) or {}).get("Retry-After")
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        pass
    try:
        when = email.utils.parsedate_to_datetime(value)
        return max(0.0, (when - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError):
        return None


class CompaniesHouseClient:
    """One client is meant for one check: `max_wait_seconds` limits its total waiting."""

    def __init__(self, api_key: str, base_url: str, timeout: float = 10.0, *,
                 limiter: RateLimiter | None = None, cache=None, settings: dict | None = None,
                 sleep=time.sleep, clock=time.time):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.settings = settings or api_settings()
        self.limiter = limiter if limiter is not None else shared_limiter()
        self.file_cache = cache  # None: no file cache
        self.sleep, self.clock = sleep, clock

        self.call_count = 0  # requests sent to Companies House, retries included
        self.cache_hits = 0  # responses read from the file cache
        self.fetched_at: list[float] = []  # when each response was fetched from Companies House
        self.waited = 0.0
        self._cache: dict[tuple, dict | None] = {}  # lives as long as this client (one check)

        self.session = requests.Session()
        self.session.auth = (api_key, "")  # Basic Auth: API key as username, empty password
        self.session.headers["Accept"] = "application/json"

    # ---------- Core ----------

    def _get(self, endpoint: str, params: dict | None = None) -> dict | None:
        """Make one GET request. Return None on 404 (no data); raise on other errors.

        Responses are cached in memory, so the same request is never sent twice in one check.
        """
        key = (endpoint, tuple(sorted((params or {}).items())))
        if key not in self._cache:
            self._cache[key] = self._cached_request(endpoint, params, key)
        return self._cache[key]

    def _cached_request(self, endpoint: str, params: dict | None, key: tuple) -> dict | None:
        file_key = json.dumps([key[0], [list(item) for item in key[1]]])
        if self.file_cache is not None:
            hit = self.file_cache.get(file_key)
            if hit:
                self.cache_hits += 1
                self.fetched_at.append(hit.fetched_at)
                return hit.body
        body = self._request(endpoint, params)
        now = self.clock()
        self.fetched_at.append(now)
        if self.file_cache is not None:
            self.file_cache.put(file_key, body, now)
        return body

    def _pause(self, seconds: float) -> None:
        """Wait, unless this check would wait too long in total."""
        if seconds <= 0:
            return
        if self.waited + seconds > self.settings["max_wait_seconds"]:
            raise RateLimitError(seconds)
        self.waited += seconds
        self.sleep(seconds)

    def _send(self, endpoint: str, params: dict | None):
        self._pause(self.limiter.wait_time())
        self.limiter.record()
        self.call_count += 1
        return self.session.get(f"{self.base_url}{endpoint}", params=params, timeout=self.timeout)

    def _request(self, endpoint: str, params: dict | None) -> dict | None:
        backoff = self.settings["retry_backoff_seconds"]
        retries = len(backoff)
        for attempt in range(retries + 1):
            last = attempt == retries
            try:
                response = self._send(endpoint, params)
            except (requests.Timeout, requests.ConnectionError) as e:
                if last:
                    raise CompaniesHouseError(
                        f"Network error [{endpoint}] after {retries} retries: {e}") from e
                self._pause(backoff[attempt])
                continue
            except requests.RequestException as e:
                raise CompaniesHouseError(f"Network error [{endpoint}]: {e}") from e

            status = response.status_code
            if status == 404:
                return None
            if status == 429:
                wait = retry_after_seconds(response)
                if wait is None:
                    wait = self.limiter.time_until_oldest_expires() or backoff[min(attempt, retries - 1)]
                if last:
                    raise RateLimitError(wait)
                self._pause(wait)
                continue
            if status in RETRY_STATUSES:
                if last:
                    raise CompaniesHouseError(
                        f"API error [{endpoint}]: {status} after {retries} retries")
                self._pause(backoff[attempt])
                continue
            if not response.ok:  # 401 and other errors are not retried
                raise CompaniesHouseError(
                    f"API error [{endpoint}]: {status} {response.text[:200]}")
            try:
                return response.json()
            except ValueError as e:  # a 200 that is not JSON, such as an error page from a proxy
                raise CompaniesHouseError(f"API error [{endpoint}]: the reply was not valid data") from e

    def data_source(self) -> dict:
        """Where this check's data came from, for the report."""
        def iso(ts):
            return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds")
        times = self.fetched_at
        return {
            "api_requests": self.call_count,
            "cached_responses": self.cache_hits,
            "file_cache": self.file_cache is not None,
            "oldest_fetched_at": iso(min(times)) if times else None,
            "newest_fetched_at": iso(max(times)) if times else None,
        }
    def _get_all(self, endpoint: str, page_size: int = 50, **params) -> list[dict]:
        """Return the items from all pages of a paginated endpoint."""
        items: list[dict] = []
        start = 0
        while True:
            data = self._get(
                endpoint, {**params, "items_per_page": page_size, "start_index": start}
            )
            if not data:
                break
            page = data.get("items", [])
            items.extend(page)
            start += len(page)
            if not page or start >= data.get("total_results", 0):
                break
        return items

    # ---------- Endpoints ----------

    def get_company(self, number: str) -> dict | None:
        return self._get(f"/company/{number}")

    def get_officers(self, number: str) -> list[dict]:
        return self._get_all(f"/company/{number}/officers", page_size=35)

    def get_pscs(self, number: str, register_view: bool = False) -> list[dict]:
        return self._get_all(
            f"/company/{number}/persons-with-significant-control",
            register_view=str(register_view).lower(),
        )

    def get_psc_statements(self, number: str, register_view: bool = False) -> list[dict]:
        return self._get_all(
            f"/company/{number}/persons-with-significant-control-statements",
            register_view=str(register_view).lower(),
        )

    def get_exemptions(self, number: str) -> dict | None:
        return self._get(f"/company/{number}/exemptions")

    def get_appointments(self, link: str, limit: int) -> dict | None:
        """Return up to `limit` appointments of an officer and the total, or None on 404.

        `link` is links.officer.appointments from the officers list. The API returns at
        most 50 items per page.
        """
        items: list[dict] = []
        total = 0
        while True:
            data = self._get(
                link, {"items_per_page": min(50, limit - len(items)), "start_index": len(items)}
            )
            if not data:
                break
            page = data.get("items") or []
            items.extend(page)
            total = data.get("total_results", len(items))
            if not page or len(items) >= min(limit, total):
                break
        if not items and not total:
            return None
        return {"items": items[:limit], "total_results": total}

    def get_filing_history_page(self, number: str, categories: str, start: int,
                                per_page: int = 100) -> dict | None:
        """One page of filings, newest first, only of the given comma-separated categories."""
        return self._get(f"/company/{number}/filing-history",
                         {"category": categories, "items_per_page": per_page, "start_index": start})

    def search_companies(self, query: str, limit: int = 10) -> list[dict]:
        data = self._get("/search/companies", {"q": query, "items_per_page": limit})
        return data.get("items", []) if data else []

    def alphabetical_search(self, query: str, limit: int = 20) -> list[dict]:
        """Companies listed alphabetically from the query: good for names as they are typed."""
        data = self._get("/alphabetical-search/companies", {"q": query, "items_per_page": limit})
        return data.get("items", []) if data else []

    def search_disqualified_officers(self, name: str, limit: int = 50) -> list[dict]:
        """People and companies on the disqualified directors register with a similar name."""
        data = self._get("/search/disqualified-officers", {"q": name, "items_per_page": limit})
        return data.get("items", []) if data else []

    def get_disqualified_officer(self, officer_id: str) -> dict | None:
        """A disqualified person's record, with every disqualification, or None on 404."""
        return self._get(f"/disqualified-officers/natural/{officer_id}")

    def get_disqualified_corporate_officer(self, officer_id: str) -> dict | None:
        """A disqualified company's record, with every disqualification, or None on 404."""
        return self._get(f"/disqualified-officers/corporate/{officer_id}")
