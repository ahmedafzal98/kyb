"""The web API: a thin HTTP layer on top of build_report.

Run with ONE worker only (`python3 main.py serve` does this): the Companies House rate
limiter lives in the process, so several workers would each allow the full limit.
"""
import json
import logging
import math
import re
import time

from fastapi import Depends, FastAPI, Query, Request, Security
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader
from starlette.exceptions import HTTPException as StarletteHTTPException

from kyb import sanctions
from kyb.apikeys import KeyStore
from kyb.client import CompaniesHouseError, RateLimitError
from kyb.ownership import normalise_number
from kyb.ratelimit import RateLimiter
from kyb.service import build_report, create_client
from kyb.thresholds import load_thresholds

log = logging.getLogger("kyb.api")

# Declared as a security scheme so /docs shows "Authorize". auto_error=False: the check
# below gives our own error JSON for a missing or wrong key.
API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False,
                              description="Your KYB API key (create one with `main.py apikey create NAME`)")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, retry_after: float | None = None):
        self.status, self.code, self.message, self.retry_after = status, code, message, retry_after


def error_response(status: int, code: str, message: str, retry_after: float | None = None):
    headers = {"Retry-After": str(max(1, math.ceil(retry_after)))} if retry_after is not None else None
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status, headers=headers)


def create_app(client_factory=create_client, key_store: KeyStore | None = None,
               settings: dict | None = None, clock=time.monotonic) -> FastAPI:
    settings = settings or load_thresholds()["web_api"]
    keys = key_store or KeyStore()
    limiters: dict[str, RateLimiter] = {}

    app = FastAPI(title="KYB API", version="1",
                  description="Company checks built from the Companies House Public Data API "
                              "and the UK Sanctions List.")
    app.add_middleware(CORSMiddleware, allow_origins=settings["cors_origins"],
                       allow_methods=["GET"], allow_headers=["X-API-Key"])

    # ---------- Errors: one JSON shape, nothing internal ----------

    @app.exception_handler(ApiError)
    async def api_error(request: Request, e: ApiError):
        return error_response(e.status, e.code, e.message, e.retry_after)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, e: StarletteHTTPException):
        codes = {404: "not_found", 405: "method_not_allowed"}
        return error_response(e.status_code, codes.get(e.status_code, "http_error"),
                              "Not found" if e.status_code == 404 else str(e.detail))

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, e: RequestValidationError):
        fields = sorted({str(err["loc"][-1]) for err in e.errors()})
        return error_response(422, "invalid_request", f"Invalid or missing: {', '.join(fields)}")

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, e: Exception):
        log.error("unexpected error: %s", type(e).__name__)
        return error_response(500, "internal_error", "Something went wrong on our side")

    # ---------- Logging: no keys, no names of people, no search text ----------

    @app.middleware("http")
    async def log_requests(request: Request, call_next):
        start = time.perf_counter()
        request.state.log = {}
        response = await call_next(request)
        route = request.scope.get("route")
        entry = {
            "endpoint": getattr(route, "path", "unmatched"),
            "status": response.status_code,
            "duration_ms": round((time.perf_counter() - start) * 1000),
            **request.state.log,
        }
        log.info(json.dumps(entry))
        return response

    # ---------- Access ----------

    def api_key(request: Request, supplied: str | None = Security(API_KEY_HEADER)) -> str:
        name = keys.verify(supplied)
        if not name:
            raise ApiError(401, "unauthorized", "A valid X-API-Key header is required")
        request.state.log["key"] = name
        limiter = limiters.setdefault(name, RateLimiter(settings["requests_per_minute"], 60, clock))
        wait = limiter.wait_time()
        if wait > 0:
            raise ApiError(429, "rate_limited",
                           f"Too many requests for this key; try again in {math.ceil(wait)} seconds",
                           retry_after=wait)
        limiter.record()
        return name

    def call_engine(request: Request, work):
        """Run engine work and turn its errors into API errors."""
        try:
            return work()
        except RateLimitError as e:
            raise ApiError(503, "companies_house_rate_limited", str(e), retry_after=e.retry_in)
        except CompaniesHouseError:
            # Details can include response text from Companies House: they are not passed on
            raise ApiError(502, "companies_house_error", "Companies House could not be reached "
                                                         "or returned an error; try again later")
        except RuntimeError:
            raise ApiError(503, "not_configured", "The service is not configured")

    # ---------- Endpoints ----------

    @app.get("/health", summary="Service status and the sanctions list date")
    def health():
        status = sanctions.list_status()
        return {"status": "ok", "sanctions_list": status}

    @app.get("/v1/search", summary="Search for companies by name")
    def search(request: Request, q: str = Query(min_length=2, max_length=100),
               limit: int = Query(10, ge=1, le=50), key: str = Depends(api_key)):
        def work():
            client = client_factory(use_cache=True)
            items = client.search_companies(q, limit)
            request.state.log.update(api_calls=getattr(client, "call_count", None),
                                     cache_hits=getattr(client, "cache_hits", None))
            return items
        items = call_engine(request, work)
        return {"results": [{
            "company_number": i.get("company_number"), "name": i.get("title"),
            "status": i.get("company_status"), "created": i.get("date_of_creation"),
            "address": i.get("address_snippet"),
        } for i in items]}

    @app.get("/v1/companies/{company_number}/report", summary="The full KYB report")
    def report(request: Request, company_number: str, refresh: bool = False,
               key: str = Depends(api_key)):
        number = normalise_number(company_number) if re.fullmatch(r"[A-Za-z0-9]{1,8}", company_number) else None
        if not number:
            raise ApiError(422, "invalid_company_number",
                           "A company number is 8 characters: 8 digits, or 2 letters and 6 digits")
        request.state.log["company_number"] = number

        def work():
            client = client_factory(use_cache=not refresh)
            try:
                return build_report(number, client=client)
            finally:
                request.state.log.update(api_calls=getattr(client, "call_count", None),
                                         cache_hits=getattr(client, "cache_hits", None))
        result = call_engine(request, work)
        if result is None:
            raise ApiError(404, "company_not_found", f"No company with number {number}")
        return result

    return app
