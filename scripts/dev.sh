#!/usr/bin/env bash
# Starts the API (port 8000) and the website (port 3000) together, for development.
# Output lines are prefixed [api] and [web]. Ctrl+C stops both; so does either one exiting.
#     scripts/dev.sh
set -u
cd "$(dirname "$0")/.."

API_PORT=8000
WEB_PORT=3000

busy=0
for entry in "api:$API_PORT" "web:$WEB_PORT"; do
  name=${entry%%:*}
  port=${entry##*:}
  if lsof -ti "tcp:$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port ($name) is already in use. Stop whatever is using it and try again." >&2
    busy=1
  fi
done
[ "$busy" = 1 ] && exit 1

set -m   # each server gets its own process group, so stopping it also stops its children

prefix() { awk -v p="[$1] " '{ print p $0; fflush() }'; }

( unset PYTHONPATH; exec .venv/bin/python main.py serve 2>&1 | prefix api ) &
api=$!
( cd web && PATH=/usr/local/bin:$PATH exec npm run dev 2>&1 | prefix web ) &
web=$!

stopped=0
stop() {
  [ "$stopped" = 1 ] && return
  stopped=1
  echo
  echo "Stopping the API and the website..."
  kill -TERM -- "-$api" "-$web" 2>/dev/null
  wait 2>/dev/null
  echo "Stopped."
}
trap 'stop; exit 130' INT TERM
trap stop EXIT

echo "API: http://127.0.0.1:$API_PORT   Website: http://localhost:$WEB_PORT   (Ctrl+C stops both)"

# If either one exits on its own (for example, it crashed), stop the other too
while kill -0 "$api" 2>/dev/null && kill -0 "$web" 2>/dev/null; do
  sleep 1
done
