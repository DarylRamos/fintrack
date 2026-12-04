#!/usr/bin/env bash
# The receipt backup (unit 2.7; context/architecture.md → Backups). Run it from Git Bash straight after the
# database routine, in the same shell, so $STAMP is set:
#
#   bash "$HOME/Documents/FinTrack/fintrack/supabase/backup-receipts.sh" prod "$STAMP"
#
# ("dev" instead of "prod" only in a rehearsal.) It asks for the project's S3 values and the backup
# passphrase at hidden prompts; they live only in this script's environment and are gone when it ends.
# Every file in the receipts bucket is streamed through gpg to <backup folder>/...-receipts/<user_id>/<id>.<ext>.gpg,
# so no unencrypted copy is written. It prints counts only, never keys or file names.
set -uo pipefail

P="${1:-}"
STAMP="${2:-}"
if [[ "$P" != prod && "$P" != dev ]] || [[ ! "$STAMP" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}$ ]]; then
  echo "usage: bash backup-receipts.sh <prod|dev> <YYYY-MM-DD-HHMM>" >&2
  exit 2
fi
DIR="$HOME/Documents/FinTrack-backups"
REC="$DIR/fintrack-backup-$P-$STAMP-receipts"
if [[ ! -f "$DIR/fintrack-backup-$P-$STAMP-public.dump.gpg" ]]; then
  echo "No $P database backup with stamp $STAMP: run the database routine first." >&2
  exit 2
fi
if [[ -e "$REC" ]]; then
  echo "The receipts folder for $STAMP already exists: delete it or use a new backup." >&2
  exit 2
fi
for TOOL in rclone gpg; do
  command -v "$TOOL" > /dev/null || { echo "$TOOL not found: open a new Git Bash window." >&2; exit 2; }
done

read -rp  "$P S3 endpoint: " RCLONE_CONFIG_FTS3_ENDPOINT
read -rp  "$P S3 region: " RCLONE_CONFIG_FTS3_REGION
read -rsp "$P S3 access key ID: " RCLONE_CONFIG_FTS3_ACCESS_KEY_ID; echo
read -rsp "$P S3 secret access key: " RCLONE_CONFIG_FTS3_SECRET_ACCESS_KEY; echo
read -rsp 'Backup passphrase: ' GPG_PASS; echo
export RCLONE_CONFIG_FTS3_TYPE=s3 RCLONE_CONFIG_FTS3_PROVIDER=Other RCLONE_CONFIG_FTS3_FORCE_PATH_STYLE=true \
  RCLONE_CONFIG_FTS3_NO_CHECK_BUCKET=true RCLONE_CONFIG_FTS3_ENDPOINT RCLONE_CONFIG_FTS3_REGION \
  RCLONE_CONFIG_FTS3_ACCESS_KEY_ID RCLONE_CONFIG_FTS3_SECRET_ACCESS_KEY

# rclone without its notices (the remotes live only in the environment, so it notes there's no config file).
rc() { rclone --log-level ERROR "$@"; }
enc() { gpg --quiet --batch --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$1" 3< <(printf '%s' "$GPG_PASS"); }
dec() { gpg --quiet --batch --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3< <(printf '%s' "$GPG_PASS"); }

# The list first, so a wrong key or endpoint fails here instead of looking like an empty bucket.
if ! LIST=$(rc lsf -R --files-only "fts3:receipts"); then
  echo "Listing the bucket FAILED (check the endpoint, region and key)." >&2
  exit 1
fi
mkdir -p "$REC"
FAILED=0
while IFS= read -r FILE <&4; do
  [[ -n "$FILE" ]] || continue
  OUT="$REC/$FILE.gpg"
  mkdir -p "$(dirname "$OUT")"
  rc cat "fts3:receipts/$FILE" | enc "$OUT" || { rm -f "$OUT"; FAILED=$((FAILED + 1)); }
done 4<<< "$LIST"
echo "receipts failed: $FAILED"

# The checks: the bucket's file count and bytes against the backup's files and their decrypted bytes.
if ! SIZE=$(rc size --json "fts3:receipts"); then
  echo "Reading the bucket's size FAILED." >&2
  exit 1
fi
COUNT=$(sed -E 's/.*"count":([0-9]+).*/\1/' <<< "$SIZE")
BYTES=$(sed -E 's/.*"bytes":([0-9]+).*/\1/' <<< "$SIZE")
FILES=0
TOTAL=0
while IFS= read -r F <&4; do
  FILES=$((FILES + 1))
  TOTAL=$((TOTAL + $(dec "$F" | wc -c)))
done 4< <(find "$REC" -type f -name '*.gpg')
echo "bucket: $COUNT files, $BYTES bytes"
echo "backup: $FILES files, $TOTAL bytes decrypted"
if [[ "$FAILED" -eq 0 && "$FILES" -eq "$COUNT" && "$TOTAL" -eq "$BYTES" ]]; then
  echo "receipt checks: PASS"
else
  echo "receipt checks: FAIL"
  exit 1
fi
