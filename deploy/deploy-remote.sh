#!/usr/bin/env bash
# Deploy to the server with one command. Run this on your Mac, from anywhere in the repository:
#   ./deploy/deploy-remote.sh
# It checks that main is committed and pushed, runs deploy/update.sh on the server over SSH,
# then checks the live site. It reads and prints no secrets or .env files.
# Settings (override with environment variables; keep the quotes around a ~ path on the server):
#   KYB_SSH_KEY     default ~/.ssh/kyb-london.pem
#   KYB_SSH_HOST    default ubuntu@51.24.112.14
#   KYB_REMOTE_DIR  default ~/KYB   (on the server)
set -euo pipefail

SSH_KEY="${KYB_SSH_KEY:-$HOME/.ssh/kyb-london.pem}"
SSH_HOST="${KYB_SSH_HOST:-ubuntu@51.24.112.14}"
REMOTE_DIR="${KYB_REMOTE_DIR:-"~/KYB"}"   # "~" is expanded on the server, not here
SITE="https://gelvo.co.uk"

stop() {
  echo "NOT DEPLOYED: $1" >&2
  exit 1
}

cd "$(dirname "$0")/.."

# ---------- Checks before deploying ----------

branch="$(git rev-parse --abbrev-ref HEAD)"
[[ "$branch" == "main" ]] || stop "you are on '$branch'. Switch to main first: git switch main"

[[ -z "$(git status --porcelain --untracked-files=no)" ]] ||
  stop "there are uncommitted changes. Commit them (or undo them), then push. See: git status"

git fetch --quiet origin main || stop "could not reach origin. Check your internet connection and GitHub access."
ahead="$(git rev-list --count origin/main..HEAD)"
behind="$(git rev-list --count HEAD..origin/main)"
[[ "$ahead" == "0" ]] || stop "$ahead commit(s) on main are not pushed. Run: git push origin main"
[[ "$behind" == "0" ]] || stop "origin has $behind commit(s) you do not have. Run: git pull --ff-only origin main"

[[ -f "$SSH_KEY" ]] || stop "the SSH key $SSH_KEY was not found. Set KYB_SSH_KEY to its path."

# ---------- Deploy ----------

fail() {
  echo
  echo "FAILED: $1"
  echo "To see the Caddy and API logs on the server, run:"
  echo "  ssh -i \"$SSH_KEY\" $SSH_HOST 'cd $REMOTE_DIR && docker compose --env-file .env.web logs --tail 100 caddy api'"
  exit 1
}

echo "Deploying $(git log -1 --format='%h %s') to $SSH_HOST"
ssh -i "$SSH_KEY" "$SSH_HOST" "cd $REMOTE_DIR && ./deploy/update.sh" || fail "the update on the server did not finish."

# ---------- Check the live site from this Mac ----------

# Succeeds when the home page returns 200 and /health says the status is ok
site_is_up() {
  home_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$SITE/" || true)"
  health="$(curl -sS --fail --max-time 20 "$SITE/health" || true)"
  [[ "$home_code" == "200" ]] && grep -Eq '"status" *: *"ok"' <<<"$health"
}

echo "Checking $SITE"
for attempt in 1 2 3 4 5 6; do
  if site_is_up; then
    echo
    echo "PASSED: $SITE/ returns 200 and $SITE/health is ok."
    exit 0
  fi
  [[ "$attempt" == "6" ]] || sleep 5   # the website can take a few seconds to start
done

health_result="not ok"
grep -Eq '"status" *: *"ok"' <<<"$health" && health_result="ok"
fail "$SITE/ returned HTTP ${home_code:-nothing} and /health is $health_result (need 200 and ok)."
