#!/usr/bin/env bash
# Explicitly authorized staging/production operator only; no database port is exposed.
set -euo pipefail
[[ ${CONFIRM_AUTHORIZED_BACKUP:-} == yes ]] || { echo 'Explicit backup authorization required' >&2; exit 2; }
: "${DEPLOY_ENV_FILE:?Set protected Compose env file path}" "${BACKUP_DIR:?Set private BACKUP_DIR}" "${AGE_RECIPIENT:?Set approved age public recipient}"
[[ -f $DEPLOY_ENV_FILE ]] || { echo 'Environment file missing' >&2; exit 2; }
command -v docker >/dev/null; command -v age >/dev/null
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
umask 077; mkdir -p "$BACKUP_DIR"; tmp=$(mktemp "$BACKUP_DIR/.krikbuzz.XXXXXXXX"); trap 'rm -f "$tmp"' EXIT
# pg_dump uses the running container's private environment; never echo credentials.
docker compose --env-file "$DEPLOY_ENV_FILE" -f compose.deploy.yml exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges' | age -r "$AGE_RECIPIENT" > "$tmp"
[[ -s $tmp ]] || { echo 'Empty encrypted backup' >&2; exit 1; }
name="$BACKUP_DIR/krikbuzz-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump.age"; mv -n "$tmp" "$name"; [[ ! -e $tmp ]] || { echo 'Destination exists' >&2; exit 1; }; trap - EXIT
printf 'Encrypted logical backup written: %s\n' "$name"
echo 'Not PITR. Verify independent off-host copy and restore to an isolated empty system.'
