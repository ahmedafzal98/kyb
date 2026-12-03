#!/usr/bin/env bash
# Update the server to the latest code on main: pull, rebuild the images, restart.
# Data folders (.data, .cache, data/sanctions) and the Caddy certificates are not touched.
#   ./deploy/update.sh
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE=(docker compose --env-file .env.production)

echo "Pulling the latest code"
git pull --ff-only origin main

echo "Rebuilding the API and the website (the website build takes a few minutes)"
"${COMPOSE[@]}" build

echo "Refreshing the Caddy image and restarting the stack"
"${COMPOSE[@]}" pull caddy
"${COMPOSE[@]}" up -d --remove-orphans
docker image prune -f >/dev/null

echo "Waiting for the API to report healthy"
healthy=no
for _ in $(seq 1 24); do
  state="$(docker inspect --format '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q api)" 2>/dev/null || echo unknown)"
  if [[ "$state" == "healthy" ]]; then
    healthy=yes
    break
  fi
  sleep 5
done

if [[ "$healthy" != "yes" ]]; then
  echo "The API is not healthy after 2 minutes. Look at: ${COMPOSE[*]} logs api" >&2
  exit 1
fi
"${COMPOSE[@]}" ps
echo "Update finished: $(date -Is)"
