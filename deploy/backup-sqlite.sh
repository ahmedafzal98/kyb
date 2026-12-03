#!/usr/bin/env bash
# Timestamped backup of the SQLite databases in ./.data (API keys, feedback, waitlist).
# Uses SQLite's own .backup command, so it is safe while the API is running.
# Writes backups/kyb-YYYYmmdd-HHMMSS.tar.gz (mode 600) and keeps only the newest BACKUP_KEEP
# archives (default 14). Run as root from crontab, so it can read the data folder.
#
# The backups contain hashed API keys and the waitlist emails: keep them off shared storage.
# .env.production is NOT in the backup; keep a separate copy of it somewhere safe.
set -euo pipefail

cd "$(dirname "$0")/.."

# BACKUP_KEEP from the environment, else from .env.production, else 14
keep_from_file=""
if [[ -f .env.production ]]; then
  keep_from_file="$(sed -n 's/^BACKUP_KEEP=//p' .env.production | tail -n 1)"
fi
KEEP="${BACKUP_KEEP:-${keep_from_file:-14}}"
if ! [[ "$KEEP" =~ ^[0-9]+$ ]] || (( KEEP < 1 )); then
  echo "BACKUP_KEEP must be a whole number of 1 or more, not '$KEEP'" >&2
  exit 1
fi

mkdir -p backups
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

count=0
for db in .data/*.sqlite3; do
  [[ -e "$db" ]] || break
  name="$(basename "$db")"
  sqlite3 "$db" ".backup '$WORK/$name'"
  check="$(sqlite3 "$WORK/$name" 'PRAGMA integrity_check;')"
  if [[ "$check" != "ok" ]]; then
    echo "Backup of $name failed the integrity check: $check" >&2
    exit 1
  fi
  count=$((count + 1))
done

if (( count == 0 )); then
  echo "No databases in .data yet: nothing to back up ($(date -Is))"
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="backups/kyb-${STAMP}.tar.gz"
tar -czf "$ARCHIVE" -C "$WORK" .
chmod 600 "$ARCHIVE"
echo "Backed up $count database(s) to $ARCHIVE"

# Newest first; drop everything after the first KEEP
ls -1t backups/kyb-*.tar.gz | tail -n +"$((KEEP + 1))" | while IFS= read -r old; do
  rm -f -- "$old"
  echo "Removed old backup $old"
done
