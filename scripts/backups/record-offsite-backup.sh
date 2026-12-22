#!/usr/bin/env bash

set -euo pipefail

BACKUP_DIR="${DATABASE_BACKUP_DIR:-/var/backups/colorado-traffic-tracker/database}"
RECEIPT_FILE="${OFFSITE_BACKUP_RECEIPT_FILE:-/var/lib/colorado-traffic-tracker/backups/offsite-last-success}"

fail() {
  printf '[offsite-backup-receipt] failed: %s\n' "$*" >&2
  exit 1
}

weather_index() {
  local manifest="$BACKUP_DIR/weather/index.sha256"
  [[ -f "$manifest" && ! -L "$manifest" && ! -L "$BACKUP_DIR/weather" ]] \
    || fail "weather index is missing or not a regular file"

  # Hash and parse one snapshot even if an export replaces the index mid-read.
  python3 -I -B - "$manifest" "$normalized_checksum" <<'PY'
import hashlib
import re
import sys
from datetime import datetime
from pathlib import Path

data = Path(sys.argv[1]).read_bytes()
if not data or hashlib.sha256(data).hexdigest() != sys.argv[2]:
    sys.exit("Empty weather index or checksum mismatch")
pattern = rb"[0-9a-f]{64}  (weather-([0-9]{8})-([0-9]{8}T[0-9]{6}Z)\.json\.gz)\n"
for number, line in enumerate(data.splitlines(keepends=True), 1):
    match = re.fullmatch(pattern, line)
    if not match or int(match[2]) != number:
        sys.exit("Invalid weather index entry or missing part")
    try:
        timestamp = datetime.strptime(match[3].decode("ascii"), "%Y%m%dT%H%M%SZ")
    except ValueError:
        sys.exit("Invalid weather part timestamp")
print("latest_part=" + match[1].decode("ascii"))
print("latest_at=" + timestamp.isoformat() + "Z")
PY
}

filename="${1:-}"
checksum="${2:-}"

[[ "$checksum" =~ ^[0-9a-fA-F]{64}$ ]] \
  || fail "invalid SHA-256 checksum"
normalized_checksum="$(printf '%s' "$checksum" | tr '[:upper:]' '[:lower:]')"

receipt_dir="$(dirname "$RECEIPT_FILE")"
if [[ "$filename" == weather-index ]]; then
  [[ "$#" == 2 ]] || fail "expected weather-index and its SHA-256 checksum"
  weather_details="$(weather_index)" || fail "unable to verify weather index"
  RECEIPT_FILE="$receipt_dir/offsite-weather-last-success"
else
  [[ "$filename" =~ ^traffic-[0-9]{8}T[0-9]{6}Z\.dump$ ]] \
    || fail "invalid backup filename"
  manifest="$BACKUP_DIR/$filename.sha256"
  [[ -f "$BACKUP_DIR/$filename" && -f "$manifest" ]] \
    || fail "backup or checksum manifest is missing"

  expected="$(awk 'NR == 1 {print $1}' "$manifest")"
  normalized_expected="$(printf '%s' "$expected" | tr '[:upper:]' '[:lower:]')"
  [[ "$normalized_checksum" == "$normalized_expected" ]] \
    || fail "checksum does not match the server manifest"
fi

mkdir -p "$receipt_dir"
partial="$(mktemp "$receipt_dir/.offsite-last-success.XXXXXX")"
trap 'rm -f "$partial"' EXIT

{
  printf 'completed_at=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf 'backup_file=%s\n' "$filename"
  printf 'sha256=%s\n' "$normalized_checksum"
  if [[ "$filename" == weather-index ]]; then
    printf '%s\n' "$weather_details"
  fi
} > "$partial"

chmod 0640 "$partial"
mv "$partial" "$RECEIPT_FILE"
trap - EXIT

printf '[offsite-backup-receipt] recorded: %s\n' "$filename"
