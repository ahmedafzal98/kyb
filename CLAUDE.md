# KYB

## Working rules (to save time and tokens)

Reading code

- Do not cat whole files. Use grep -n to find the place, then read only those lines.
- Do not re-read a file you already read in this session unless it changed.

Tests and checks

- While working: run only the tests for the files you changed
  (for example `pytest -q tests/test_rules.py`, `npx vitest run tests/round3.test.tsx`).
- At the end, once: full pytest, full vitest, typecheck, lint, build, check:bundle.

Golden set (`.venv/bin/python main.py golden`)

- Run it ONLY when engine scoring changes: rules.py, risk.py, ownership.py,
  officers.py, sanctions.py, data/thresholds.json, data/jurisdictions.json,
  data/sic_risk.json. Never for website-only changes.
- Always use the cache (never --no-cache) unless I ask.

Live Companies House calls

- Prefer saved JSON reports in the scratchpad or cached responses.
- Fetch live data only when the task needs fresh data, and say so first.
- Never run `main.py cache clear` at the end of a task. The 24-hour cache saves
  API calls; clear it only when I ask.

Screenshots

- Only when the website's look changes, and only when I ask in the prompt.
- Default: desktop only, the companies I name. Phone only if I ask.
- Keep the screenshot script in the repo as scripts/screenshots.mjs (commit it), and
  reuse it. Never rebuild it from old transcripts.
- Build and screenshots once, at the very end, after all fixes. If a screenshot shows
  a problem, fix it and retake only that page.

Browser checks

- Only when asked, at most 1–2 pages, with a 60-second limit per script. If a script hangs,
  stop it and report; do not retry. Always kill any servers or Chrome you started before
  finishing.

Scratch files

- Put scratch scripts in their own folder; never name them like standard
  modules (inspect.py, json.py, types.py).
- Do not use `sleep` or `timeout`; run long commands in the background.

Reporting

- End each task with a short report: what changed, test counts, golden result
  (if run), and anything I must decide. No long logs.

## Project facts

- KYB checks UK companies against the Companies House Public Data API and the UK
  Sanctions List and produces a risk report (profile, ownership, officers, filings,
  sanctions, red flags, risk level with a plain-English explanation).
- Python: always `.venv/bin/python` (never another python3), after `unset PYTHONPATH`.
  Example: `unset PYTHONPATH; .venv/bin/python -m pytest -q tests/test_rules.py`.
- CLI: `main.py` (check, search, golden, sanctions, apikey, serve, cache, cleanup, feedback, waitlist).
- Engine: `kyb/` (rules.py, risk.py, ownership.py, officers.py, sanctions.py,
  filings.py, client.py, cache.py, business.py, runtime.py, retention.py); scoring data in `data/*.json`.
- Web API: FastAPI in `kyb/api.py` (+ `kyb/service.py`, `kyb/apikeys.py`);
  start with `main.py serve` (one worker only).
- Website: Next.js in `web/` (`npm run test|typecheck|lint|build|check:bundle`).
- Tests: Python in `tests/`, web in `web/tests/`.
- Golden set: `data/golden_companies.json`, run by `.venv/bin/python main.py golden`.
  Never change expected levels to fit results; fix the engine or ask me.
- Secrets: API key lives in `.env`; never commit it.
- Commits: short imperative title in sentence case, no prefix
  (e.g. "Owner jurisdictions, timeline duplicates, readable evidence").
- Commit only when asked. Never push.
