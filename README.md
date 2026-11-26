# KYB

Checks UK companies using the Companies House Public Data API and the UK Sanctions List,
and produces a risk report: company profile, ownership chain, officers and their other
appointments, recent changes, sanctions screening, red flags, and a risk level with a
plain-English explanation.

It can be used from the command line or as a web API.

## Install

Needs Python 3.10 or newer.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Create a `.env` file with your Companies House API key (never commit it; `.env` is
ignored by git):

```
COMPANIES_HOUSE_API_KEY=your-key-here
```

Download the UK Sanctions List (do this regularly; reports warn when the local copy is
more than 7 days old):

```bash
.venv/bin/python main.py sanctions update
```

## Command line

```bash
.venv/bin/python main.py check 00445790            # report for one company
.venv/bin/python main.py check 00445790 --json     # the report as JSON
.venv/bin/python main.py check 00445790 --no-cache # do not read or write the cache
.venv/bin/python main.py search tesco
.venv/bin/python main.py golden                    # the regression set (live API calls)
.venv/bin/python main.py cache clear               # delete cached Companies House data
```

## Web API

### Create an API key

```bash
.venv/bin/python main.py apikey create acme-ltd    # prints the key once: store it safely
.venv/bin/python main.py apikey list               # names and created dates only
.venv/bin/python main.py apikey delete acme-ltd
```

Only a hash of each key is stored, in `.data/api_keys.sqlite3` (ignored by git).

### Start the server

```bash
.venv/bin/python main.py serve                     # http://127.0.0.1:8000
```

**Run one worker only.** The Companies House rate limiter (550 requests per 5 minutes,
below the official 600) lives inside the process: several workers or several servers
would each allow the full limit. `main.py serve` always starts exactly one worker. Do not
start it with `uvicorn --workers` or behind several processes.

Interactive API documentation: http://127.0.0.1:8000/docs

### Endpoints

Every endpoint except `/health` needs an `X-API-Key` header. Each key may make 30
requests per minute (set in `data/thresholds.json`).

```bash
# Status and the date of the local sanctions list (no key needed)
curl http://127.0.0.1:8000/health

# Search for companies
curl -H "X-API-Key: $KYB_KEY" "http://127.0.0.1:8000/v1/search?q=tesco"

# Full report (cached Companies House data may be up to 24 hours old)
curl -H "X-API-Key: $KYB_KEY" http://127.0.0.1:8000/v1/companies/00445790/report

# Full report with fresh data (skips the cache)
curl -H "X-API-Key: $KYB_KEY" "http://127.0.0.1:8000/v1/companies/00445790/report?refresh=true"
```

### Errors

All errors have the same shape:

```json
{"error": {"code": "company_not_found", "message": "No company with number 99999999"}}
```

| Status | Code | When |
|---|---|---|
| 401 | `unauthorized` | Missing or unknown API key |
| 404 | `company_not_found` | No company with that number |
| 422 | `invalid_company_number`, `invalid_request` | Bad company number or parameters |
| 429 | `rate_limited` | Too many requests for this key (see `Retry-After`) |
| 502 | `companies_house_error` | Companies House could not be reached or returned an error |
| 503 | `companies_house_rate_limited` | Companies House rate limit reached (see `Retry-After`) |

Errors never include the Companies House API key, stack traces or personal data.

### Logging and privacy

The API logs one line per request: time, endpoint, company number, status code,
duration, Companies House calls, cache hits and the API key's name. It never logs the key
itself, search text, or names of people. CORS allows `http://localhost:3000` only
(`web_api.cors_origins` in `data/thresholds.json`).

Reports contain personal data from Companies House (names of directors and owners), as
published on the public register. The response cache (`.cache/`) and the sanctions list
copy (`data/sanctions/`) are ignored by git; clear the cache with `main.py cache clear`.

## Tests

```bash
.venv/bin/python -m pytest
```

The tests make no network calls.
