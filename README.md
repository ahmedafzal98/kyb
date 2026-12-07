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
ignored by git). `.env.example` lists every setting:

```
COMPANIES_HOUSE_API_KEY=your-key-here
```

Download the UK Sanctions List (do this regularly; reports warn when the local copy is
more than 7 days old):

```bash
.venv/bin/python main.py sanctions update
```

### Use the project's Python

Always run the project with `.venv/bin/python` (as in every command below), not a
`python3` from another installation. Check that `PYTHONPATH` is empty first:

```bash
echo $PYTHONPATH        # must print an empty line
unset PYTHONPATH        # if it does not
```

A `PYTHONPATH` that points at another Python's packages (for example miniconda's) makes
the project load mismatched packages and can stop the web server from starting.

## Command line

```bash
.venv/bin/python main.py check 00445790            # report for one company
.venv/bin/python main.py check 00445790 --json     # the report as JSON
.venv/bin/python main.py check 00445790 --no-cache # do not read or write the cache
.venv/bin/python main.py search tesco
.venv/bin/python main.py golden                    # the regression set (live API calls)
.venv/bin/python main.py cache clear               # delete cached Companies House data
.venv/bin/python main.py feedback stats            # counts of the report-page answers and the waitlist
.venv/bin/python main.py waitlist list             # email addresses on the waitlist
.venv/bin/python main.py waitlist delete EMAIL     # remove one (for deletion requests)
.venv/bin/python main.py cleanup                   # delete data older than the privacy policy allows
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

Interactive API documentation: http://127.0.0.1:8000/docs. Click **Authorize**, paste
your API key, and "Try it out" will send it.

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

# One answer from the report page (the website sends these; 20 a minute per key)
curl -X POST -H "X-API-Key: $KYB_KEY" -H "Content-Type: application/json" \
  -d '{"kind": "useful", "answer": "yes", "company_type": "ltd", "risk_level": "Low"}' \
  http://127.0.0.1:8000/v1/feedback
```

Feedback is saved in `.data/feedback.sqlite3`: only the kind (`purpose`, `useful` or
`useful_comment`), the answer, the comment, the company type, the risk level and the date.
No IP address, company number or name is accepted or stored.

Waitlist sign-ups (`POST /v1/waitlist` with `email`, `interest` of `monitoring`, `bulk` or
`api`, and `consent: true`; 10 a minute per key) are saved in `.data/waitlist.sqlite3`: the
email address, the interest and the date only. Email addresses are never logged.

The owner name, contact email, hosting and retention periods shown on `/terms` and
`/privacy` are set in one place: `web/src/lib/site.ts`.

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

## Website

A public website (Next.js, in `web/`) where anyone can search a UK company and read its
report. It has no login. Its server calls the web API above; the browser never sees the
API key.

Needs Node.js 20.9 or newer (22.12 or newer is recommended: some development tools warn
on older versions).

### Install and configure

```bash
cd web
npm install
cp .env.example .env.local      # then edit .env.local
```

In `web/.env.local` (ignored by git), set:

- `KYB_API_URL`: where the web API runs, for example `http://127.0.0.1:8000`
- `KYB_API_KEY`: a key from `.venv/bin/python main.py apikey create website`

Never give these a `NEXT_PUBLIC_` prefix: that would send the key to every visitor.

### Run everything

For development, one command starts both (API on 8000, website on 3000; Ctrl+C stops both): `scripts/dev.sh`. Or start them separately:

In one terminal, the API (one worker):

```bash
.venv/bin/python main.py serve
```

In another, the website:

```bash
cd web
npm run build && npm run start     # production, http://localhost:3000
# or: npm run dev                  # development, with live reload
```

Each visitor may request 10 reports and 20 searches per minute (set in `.env.local`).
Visitors are told apart by IP address only when the website runs behind a reverse proxy
that sets `X-Forwarded-For` and `KYB_TRUST_PROXY=1` is set; otherwise all visitors share
one limit, because the header could be faked.

### Checks

```bash
cd web
npm run typecheck && npm run lint && npm test && npm run build
npm run check:bundle               # after a build: the API key is not in the browser bundle
```

## Running in production

Settings come only from environment variables. Every one is listed, with a comment, in
`.env.example` (API and command line) and `web/.env.example` (website).

**API** (`main.py serve`)

- `KYB_ENV=production`: turns off `/docs`, `/redoc` and `/openapi.json`, and refuses to
  start without `COMPANIES_HOUSE_API_KEY`. `/health` stays public: the website reads the
  sanctions list date from it.
- `KYB_API_HOST` and `KYB_API_PORT`: where it listens (default `127.0.0.1:8000`; use
  `0.0.0.0` inside a container).
- `KYB_CORS_ORIGINS`: comma-separated browser origins. Leave it unset in production: the
  website calls the API from its own server, so no browser origin is needed.
- Create the website's key with `main.py apikey create website`.

**Website** (`npm run build`, then `npm start`)

- `KYB_ENV=production`, `KYB_API_URL`, `KYB_API_KEY` and `KYB_SITE_URL` (the public
  address, for link previews). In production it refuses to start without the last three.
- Set them before `npm run build` as well as at start: pages built ahead of time keep the
  site URL from the build, and `KYB_ENV` at build time adds `upgrade-insecure-requests` to
  the Content-Security-Policy.
- `KYB_TRUST_PROXY=1` behind a reverse proxy that sets `X-Forwarded-For`, so the
  per-visitor limits count visitors and not the proxy. Never set it without a proxy.

**One of each.** Run exactly one API worker and one website instance. The Companies House
rate limit and the per-visitor limits are counted in memory, in each process: two of either
would each allow the full limit.

**Persistent disk.** These folders must survive restarts and deploys (or point the matching
variable at a folder that does):

| Folder | Holds | Variable |
| --- | --- | --- |
| `.data/` | API keys, feedback, the waitlist | `KYB_DATA_DIR` |
| `.cache/` | Companies House responses (24 hours) | `KYB_CACHE_DIR` |
| `data/sanctions/` | the local UK Sanctions List | `KYB_SANCTIONS_DIR` |

**Two scheduled jobs** (cron or your host's scheduler), from the project folder. The sanctions
list is refreshed weekly (every Monday) and the cleanup runs daily, as in `deploy/crontab.example`:

```bash
.venv/bin/python main.py sanctions update   # weekly: the latest UK Sanctions List
.venv/bin/python main.py cleanup            # daily: feedback and waitlist rows older than 24 months, expired cache entries
```

How long each kind of data is kept is set in `data/retention.json`. The privacy policy
and `main.py cleanup` both read it, so they always agree. Rebuild the website after
changing it, and update `legalUpdated` in `web/src/lib/site.ts`.

## Tests

```bash
.venv/bin/python -m pytest         # Python: engine and API
cd web && npm test                 # website
```

The tests make no network calls.
# kyb
