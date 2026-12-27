#!/usr/bin/env bash
# Restore ONLY to a new isolated, empty, explicitly named test database; never to production.
set -euo pipefail
[[ ${CONFIRM_ISOLATED_RESTORE:-} == yes ]] || { echo 'Explicit isolated restore authorization required' >&2; exit 2; }
: "${PGHOST:?Set isolated PGHOST}" "${PGUSER:?Set PGUSER}" "${PGDATABASE:?Set disposable PGDATABASE}" "${ENCRYPTED_BACKUP:?Set encrypted backup path}" "${AGE_IDENTITY_FILE:?Set protected identity-file path}"
[[ $PGDATABASE =~ ^krikbuzz_restore_[a-zA-Z0-9_]+$ ]] || { echo 'Restore database name must start with krikbuzz_restore_' >&2; exit 2; }
[[ -f $ENCRYPTED_BACKUP && -f $AGE_IDENTITY_FILE ]] || { echo 'Backup or identity file missing' >&2; exit 2; }
command -v age >/dev/null; command -v pg_restore >/dev/null; command -v psql >/dev/null
# The database name is a guard, not proof of isolation. Operator must verify the server.
count=$(psql -X -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','p','v','m','S','f')")
[[ $count = 0 ]] || { echo 'Target database is not empty; refusing restore' >&2; exit 1; }
umask 077; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
age -d -i "$AGE_IDENTITY_FILE" "$ENCRYPTED_BACKUP" > "$tmp/backup.dump"
pg_restore --list "$tmp/backup.dump" >/dev/null
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$PGDATABASE" "$tmp/backup.dump"
echo 'Restore completed into the named test database. Verify schema, counts and replay before deleting it; partial failure requires discarding the test database.'
