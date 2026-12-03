#!/usr/bin/env bash
# Downloads the latest UK Sanctions List into ./data/sanctions, then restarts the API so it
# loads the new copy (the API keeps the list in memory). Run weekly from crontab.
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE=(docker compose --env-file .env.production)

echo "Downloading the UK Sanctions List: $(date -Is)"
"${COMPOSE[@]}" run --rm --no-deps api python main.py sanctions update

echo "Restarting the API to load the new list"
"${COMPOSE[@]}" restart api

echo "API health: $("${COMPOSE[@]}" exec -T api python -c \
  "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).read().decode())")"
