#!/usr/bin/env bash
# Daily housekeeping, run from crontab.
#   1. Deletes data older than data/retention.json allows (feedback, waitlist, cached responses).
#   2. Frees disk space: unused Docker images, and build cache older than 7 days.
# Live containers and their volumes are never touched.
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE=(docker compose --env-file .env.production)

echo "Cleanup started: $(date -Is)"
"${COMPOSE[@]}" run --rm --no-deps api python main.py cleanup

docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null
echo "Disk: $(df -h / | awk 'NR==2 {print $4 " free of " $2}')"
echo "Cleanup finished: $(date -Is)"
