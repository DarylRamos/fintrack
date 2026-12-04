#!/usr/bin/env bash
# The restore drill (unit 2.7; context/architecture.md → Backups). From Git Bash:
#
#   bash "$HOME/Documents/FinTrack/fintrack/supabase/restore-drill.sh" prod <YYYY-MM-DD-HHMM>
#
# ("dev" instead of "prod" only in a rehearsal.) It proves a backup is complete and loads, without touching
# either project's tables: the database files go into a throwaway Postgres server on this computer
# (localhost only, port 55432, in UTC), the receipts into development's receipts/restore-drill/ folder.
# The tear-down (purge that folder, stop the server, delete its folder) runs whenever the script ends,
# also after a failure or Ctrl+C. Strings, keys and the passphrase are asked at hidden prompts and live only
# in this script's environment. It prints counts, table names and pass or fail, never data or file names.
set -uo pipefail

P="${1:-}"
STAMP="${2:-}"
if [[ "$P" != prod && "$P" != dev ]] || [[ ! "$STAMP" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}$ ]]; then
  echo "usage: bash restore-drill.sh <prod|dev> <YYYY-MM-DD-HHMM>" >&2
  exit 2
fi
REPO="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$HOME/Documents/FinTrack-backups"
PUB="$DIR/fintrack-backup-$P-$STAMP-public.dump.gpg"
AUTH="$DIR/fintrack-backup-$P-$STAMP-auth.sql.gpg"
REC="$DIR/fintrack-backup-$P-$STAMP-receipts"
DRILL="$HOME/fintrack-drill"
PORT=55432
DEST="ftdev:receipts/restore-drill"

for TOOL in rclone gpg pg_dump pg_restore psql initdb pg_ctl createdb pg_isready; do
  command -v "$TOOL" > /dev/null || { echo "$TOOL not found: open a new Git Bash window." >&2; exit 2; }
done
for F in "$PUB" "$AUTH"; do
  [[ -f "$F" ]] || { echo "Missing a $P database file for stamp $STAMP." >&2; exit 2; }
done
[[ -d "$REC" ]] || { echo "Missing the $P receipts folder for stamp $STAMP." >&2; exit 2; }
if [[ -e "$DRILL" ]]; then
  echo "$DRILL exists: an earlier drill wasn't torn down. Stop its server (pg_ctl -D \"$DRILL/data\" stop) and delete the folder." >&2
  exit 2
fi
if pg_isready -q -h localhost -p "$PORT"; then
  echo "A server already answers on port $PORT: stop it first." >&2
  exit 2
fi

read -rsp "$P postgres session string: " SRC_URL; echo
read -rsp 'Backup passphrase: ' GPG_PASS; echo
read -rp  "$P S3 endpoint: " RCLONE_CONFIG_FTS3_ENDPOINT
read -rp  "$P S3 region: " RCLONE_CONFIG_FTS3_REGION
read -rsp "$P S3 access key ID: " RCLONE_CONFIG_FTS3_ACCESS_KEY_ID; echo
read -rsp "$P S3 secret access key: " RCLONE_CONFIG_FTS3_SECRET_ACCESS_KEY; echo
if [[ "$P" == dev ]]; then
  # The rehearsal: the backup's project is development, so the same key writes the drill's copy.
  RCLONE_CONFIG_FTDEV_ENDPOINT=$RCLONE_CONFIG_FTS3_ENDPOINT
  RCLONE_CONFIG_FTDEV_REGION=$RCLONE_CONFIG_FTS3_REGION
  RCLONE_CONFIG_FTDEV_ACCESS_KEY_ID=$RCLONE_CONFIG_FTS3_ACCESS_KEY_ID
  RCLONE_CONFIG_FTDEV_SECRET_ACCESS_KEY=$RCLONE_CONFIG_FTS3_SECRET_ACCESS_KEY
else
  read -rp  'dev S3 endpoint: ' RCLONE_CONFIG_FTDEV_ENDPOINT
  read -rp  'dev S3 region: ' RCLONE_CONFIG_FTDEV_REGION
  read -rsp 'dev S3 access key ID: ' RCLONE_CONFIG_FTDEV_ACCESS_KEY_ID; echo
  read -rsp 'dev S3 secret access key: ' RCLONE_CONFIG_FTDEV_SECRET_ACCESS_KEY; echo
fi
for R in FTS3 FTDEV; do
  export RCLONE_CONFIG_${R}_TYPE=s3 RCLONE_CONFIG_${R}_PROVIDER=Other RCLONE_CONFIG_${R}_FORCE_PATH_STYLE=true \
    RCLONE_CONFIG_${R}_NO_CHECK_BUCKET=true RCLONE_CONFIG_${R}_ENDPOINT RCLONE_CONFIG_${R}_REGION \
    RCLONE_CONFIG_${R}_ACCESS_KEY_ID RCLONE_CONFIG_${R}_SECRET_ACCESS_KEY
done

rc() { rclone --log-level ERROR "$@"; }
dec() { gpg --quiet --batch --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3< <(printf '%s' "$GPG_PASS"); }
# psql on the drill's server; Windows psql ends lines with \r, which the comparisons mustn't see.
q() { psql -h localhost -p "$PORT" -U postgres -d drill -v ON_ERROR_STOP=1 -qAt "$@" | tr -d '\r'; }

# Files under restore-drill/, listed from the bucket's root: listing a folder that doesn't exist is an error.
drill_files() { rc lsf -R --files-only --include "restore-drill/**" "ftdev:receipts" | wc -l; }
if ! LEFT=$(drill_files) || [[ "$LEFT" -ne 0 ]]; then
  echo "Development's restore-drill/ folder isn't empty (or the dev key failed): stopping before any change." >&2
  exit 2
fi

START=$(date +%s)
RESULT=PASS
fail() { echo "  FAIL: $1"; RESULT=FAIL; }

teardown() {
  trap - EXIT
  echo "tear-down:"
  [[ "$DEST" == "ftdev:receipts/restore-drill" ]] && rc purge "$DEST" 2> /dev/null
  echo "  restore-drill files left: $(drill_files)"
  if [[ -d "$DRILL/data" ]]; then
    pg_ctl -D "$DRILL/data" -w -m fast stop > /dev/null 2>&1
  fi
  # pg_ctl's exit code isn't trusted on its own: ask the port.
  if pg_isready -q -h localhost -p "$PORT"; then
    echo "  server STILL RUNNING on port $PORT: run pg_ctl -D \"$DRILL/data\" stop, then delete $DRILL"
    RESULT=FAIL
  else
    echo "  server stopped"
    rm -rf "$DRILL" && echo "  drill folder deleted"
  fi
  echo "minutes: $(( ($(date +%s) - START) / 60 ))"
  echo "drill: $RESULT (also compare the row counts above with the SQL Editor's)"
  [[ "$RESULT" == PASS ]] || exit 1
}
trap teardown EXIT
trap 'RESULT=FAIL; exit 130' INT TERM

echo "1. throwaway server"
mkdir -p "$DRILL"
initdb -D "$DRILL/data" -U postgres --auth=trust -E UTF8 --locale=C > /dev/null || { fail "initdb"; exit 1; }
pg_ctl -D "$DRILL/data" -l "$DRILL/server.log" -w -o "-p $PORT -c listen_addresses=localhost -c timezone=UTC" start > /dev/null \
  || { fail "server start"; exit 1; }
createdb -h localhost -p "$PORT" -U postgres drill || { fail "createdb"; exit 1; }
echo "  ok"

echo "2. auth structure (from the $P project, no data)"
PGSSLMODE=require pg_dump "$SRC_URL" --schema-only --schema=auth --no-owner --no-privileges \
  | psql -h localhost -p "$PORT" -U postgres -d drill -q -o /dev/null 2> "$DRILL/auth-schema.log"
DUMPED=${PIPESTATUS[0]}
unset SRC_URL
[[ "$DUMPED" -eq 0 ]] || fail "reading the auth structure"
TABLES=$(q -c "select count(*) from information_schema.tables where table_schema = 'auth' and table_name in ('users', 'identities', 'mfa_factors')")
ERRORS=$(grep -c ERROR "$DRILL/auth-schema.log")
echo "  auth tables: $TABLES of 3; load errors: $ERRORS"
grep ERROR "$DRILL/auth-schema.log" | sed 's/^.*ERROR: *//' | sort | uniq -c | head -n 15
[[ "$TABLES" -eq 3 ]] || fail "auth tables"

echo "3. restore"
# The auth rows first (triggers off), so a public table's foreign key to auth.users finds its rows.
if { echo 'SET session_replication_role = replica;'; dec "$AUTH"; } \
  | psql -h localhost -p "$PORT" -U postgres -d drill -v ON_ERROR_STOP=1 -q -o /dev/null; then
  echo "  auth rows: ok"
else
  fail "auth rows"
fi
q -c 'drop schema public'
if dec "$PUB" | pg_restore -h localhost -p "$PORT" -U postgres -d drill --no-owner --no-privileges --exit-on-error; then
  echo "  public: ok"
else
  fail "public restore"
fi

echo "4. receipts into development's restore-drill/"
# Every receipt is at most 5 MB, so a 6 MiB cutoff uploads each in one piece, which keeps its MD5 hash for check 5.5.
FAILED=0
while IFS= read -r F <&4; do
  REL="${F#"$REC"/}"
  REL="${REL%.gpg}"
  dec "$F" | rc rcat --streaming-upload-cutoff 6Mi "$DEST/$REL" || FAILED=$((FAILED + 1))
done 4< <(find "$REC" -type f -name '*.gpg')
echo "  receipts restore failed: $FAILED"
[[ "$FAILED" -eq 0 ]] || fail "receipts restore"

echo "5. checks"
APPLIED=$(q -c "select count(*) from public._prisma_migrations where finished_at is not null and rolled_back_at is null")
FOLDERS=$(find "$REPO/prisma/migrations" -mindepth 1 -maxdepth 1 -type d | wc -l)
echo "  5.1 migrations: $APPLIED applied, $FOLDERS folders"
[[ "$APPLIED" -eq "$FOLDERS" ]] || fail "5.1 migrations"

echo "  5.2 row counts (compare with the SQL Editor's):"
q -F ' ' -f "$REPO/supabase/row-counts.sql" | sed 's/^/      /'

ORPHANS=$(q -F ' ' -c "select c.table_name, (xpath('/row/n/text()', query_to_xml(format(
  'select count(*) as n from public.%I t where not exists (select 1 from auth.users u where u.id = t.%I)',
  c.table_name, c.column_name), false, true, '')))[1]::text::int
  from information_schema.columns c where c.table_schema = 'public'
  and (c.column_name = 'user_id' or (c.table_name = 'profiles' and c.column_name = 'id')) order by 1")
CHECKED=$(grep -c . <<< "$ORPHANS")
BAD=$(awk '$2 != 0' <<< "$ORPHANS")
echo "  5.3 rows without their user: $([[ -z "$BAD" ]] && echo "0 in all $CHECKED tables" || echo "found")"
[[ -z "$BAD" && "$CHECKED" -gt 0 ]] || { [[ -n "$BAD" ]] && sed 's/^/      /' <<< "$BAD"; fail "5.3 orphans"; }

q -c "select user_id || '/' || id || '.' || case content_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
  when 'image/webp' then 'webp' else 'pdf' end from public.attachments
  where uploaded_at is not null and (transaction_id is not null or transfer_id is not null)" | sort > "$DRILL/rows.txt"
(cd "$REC" && find . -type f -name '*.gpg' | sed 's|^\./||; s|\.gpg$||' | sort) > "$DRILL/files.txt"
MISSING=$(comm -23 "$DRILL/rows.txt" "$DRILL/files.txt" | wc -l)
echo "  5.4 attached receipts without a file in the backup: $MISSING (of $(wc -l < "$DRILL/rows.txt"))"
[[ "$MISSING" -eq 0 ]] || fail "5.4 missing files"

SUMMARY=$(rclone check "fts3:receipts" "$DEST" --exclude "restore-drill/**" 2>&1 \
  | grep -oE '[0-9]+ (differences found|hashes could not be checked|matching files|files missing.*)$')
if grep -qE '^[1-9][0-9]* hashes could not be checked' <<< "$SUMMARY"; then
  echo "  5.5 some hashes couldn't be compared; comparing contents instead"
  SUMMARY=$(rclone check --download "fts3:receipts" "$DEST" --exclude "restore-drill/**" 2>&1 \
    | grep -oE '[0-9]+ (differences found|matching files|files missing.*)$')
fi
echo "  5.5 bucket against the restored copy: $(paste -sd ';' <<< "$SUMMARY" | sed 's/;/; /g')"
grep -qx '0 differences found' <<< "$SUMMARY" || fail "5.5 bucket check"
