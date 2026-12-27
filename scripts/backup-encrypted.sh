#!/usr/bin/env bash
# Authorized operator only; credentials must be supplied via protected libpq environment/PGPASSFILE.
set -euo pipefail
[[ ${CONFIRM_AUTHORIZED_BACKUP:-} == yes ]] || { echo 'Explicit backup authorization required' >&2; exit 2; }
: "${PGHOST:?Set PGHOST}" "${PGUSER:?Set PGUSER}" "${PGDATABASE:?Set PGDATABASE}" "${BACKUP_DIR:?Set private BACKUP_DIR}" "${AGE_RECIPIENT:?Set approved age public recipient}"
[[ $PGDATABASE =~ ^[a-zA-Z_][a-zA-Z_0-9-]*$ ]] || { echo 'PGDATABASE must be a database name, not a URL' >&2; exit 2; }
command -v age >/dev/null; command -v pg_dump >/dev/null
umask 077; mkdir -p "$BACKUP_DIR"; tmp=$(mktemp "$BACKUP_DIR/.krikbuzz.XXXXXXXX"); trap 'rm -f "$tmp"' EXIT
# Pipefail prevents a failed dump or encryption from being published as a backup.
pg_dump --format=custom --no-owner --no-privileges | age -r "$AGE_RECIPIENT" > "$tmp"
[[ -s $tmp ]] || { echo 'Empty encrypted backup' >&2; exit 1; }
name="$BACKUP_DIR/krikbuzz-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump.age"; mv -n "$tmp" "$name"; [[ ! -e $tmp ]] || { echo 'Destination exists' >&2; exit 1; }; trap - EXIT
printf 'Encrypted logical backup written: %s\n' "$name"
echo 'Not PITR. Verify off-host copy and restore on an isolated empty system.'
