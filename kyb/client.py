import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


class CompaniesHouseError(Exception):
    """Raised when an API or network request fails."""


class CompaniesHouseClient:
    def __init__(self, api_key: str, base_url: str, timeout: float = 10.0):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

        self.call_count = 0  # real API requests made; automatic retries are not counted
        self._cache: dict[tuple, dict | None] = {}  # lives as long as this client (one run)

        self.session = requests.Session()
        self.session.auth = (api_key, "")  # Basic Auth: API key as username, empty password
        self.session.headers["Accept"] = "application/json"

        # Automatically retry on 429 and selected 5xx responses with exponential backoff,
        # respecting the Retry-After header
        retry = Retry(
            total=3,
            backoff_factor=1,
            status_forcelist=(429, 500, 502, 503, 504),
            allowed_methods=("GET",),
            respect_retry_after_header=True,
        )
        self.session.mount("https://", HTTPAdapter(max_retries=retry))

    # ---------- Core ----------

    def _get(self, endpoint: str, params: dict | None = None) -> dict | None:
        """Make one GET request. Return None on 404 (no data); raise on other errors.

        Responses are cached in memory, so the same request is never sent twice.
        """
        key = (endpoint, tuple(sorted((params or {}).items())))
        if key not in self._cache:
            self._cache[key] = self._request(endpoint, params)
        return self._cache[key]

    def _request(self, endpoint: str, params: dict | None) -> dict | None:
        self.call_count += 1
        try:
            response = self.session.get(
                f"{self.base_url}{endpoint}", params=params, timeout=self.timeout
            )
        except requests.RequestException as e:
            raise CompaniesHouseError(f"Network error [{endpoint}]: {e}") from e

        if response.status_code == 404:
            return None
        if not response.ok:
            raise CompaniesHouseError(
                f"API error [{endpoint}]: {response.status_code} {response.text[:200]}"
            )
        return response.json()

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

    def get_filing_history(self, number: str, limit: int = 10) -> list[dict]:
        data = self._get(f"/company/{number}/filing-history", {"items_per_page": limit})
        return data.get("items", []) if data else []

    def search_companies(self, query: str, limit: int = 10) -> list[dict]:
        data = self._get("/search/companies", {"q": query, "items_per_page": limit})
        return data.get("items", []) if data else []