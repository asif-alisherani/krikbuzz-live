#!/usr/bin/env bash
# Destructive only to two NEW, uniquely named local disposable databases.
set -euo pipefail
: "${PGHOST:?Set PGHOST to local PostgreSQL host}" "${PGPORT:?Set PGPORT}" "${PGUSER:?Set PGUSER}"
case "$PGHOST" in localhost|127.0.0.1|::1) ;; *) echo 'Only local PostgreSQL is allowed' >&2; exit 2;; esac
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
tmp=$(mktemp -d); fresh="krikbuzz_audit_fresh_$$"; upgrade="krikbuzz_audit_upgrade_$$"; created_fresh=0; created_upgrade=0
cleanup(){ if ((created_fresh)); then dropdb --if-exists "$fresh"; fi; if ((created_upgrade)); then dropdb --if-exists "$upgrade"; fi; rm -rf "$tmp"; }
trap cleanup EXIT
createdb "$fresh"; created_fresh=1; createdb "$upgrade"; created_upgrade=1
url(){
 local user password='' host=$PGHOST
 user=$(node -e 'process.stdout.write(encodeURIComponent(process.env.PGUSER))')
 if [[ -n ${PGPASSWORD:-} ]]; then password=":$(node -e 'process.stdout.write(encodeURIComponent(process.env.PGPASSWORD))')"; fi
 if [[ $host == ::1 ]]; then host='[::1]'; fi
 printf 'postgresql://%s%s@%s:%s/%s?schema=public' "$user" "$password" "$host" "$PGPORT" "$1"
}
DATABASE_URL="$(url "$fresh")" npx prisma migrate deploy --schema server/prisma/schema.prisma >/dev/null
psql -X -v ON_ERROR_STOP=1 -d "$fresh" -f server/sql/demo_seed.sql >/dev/null
# Sentinel proves re-seeding does not overwrite an existing supplied fixture.
psql -X -v ON_ERROR_STOP=1 -d "$fresh" -c "UPDATE teams SET name='audit-existing-name' WHERE id='11111111-1111-4111-8111-111111111111'" >/dev/null
snapshot(){ psql -X -At -v ON_ERROR_STOP=1 -d "$1" -c "SELECT (SELECT count(*) FROM teams)||':'||(SELECT count(*) FROM players)||':'||(SELECT count(*) FROM matches)||':'||(SELECT name FROM teams WHERE id='11111111-1111-4111-8111-111111111111')"; }
before=$(snapshot "$fresh"); psql -X -v ON_ERROR_STOP=1 -d "$fresh" -f server/sql/demo_seed.sql >/dev/null; after=$(snapshot "$fresh"); [[ "$before" = "$after" && "$after" = *audit-existing-name ]] || { echo 'Seed check failed' >&2; exit 1; }
# Stage through the summary migration, seed existing data, then apply later migrations.
mkdir -p "$tmp/prisma/migrations"; cp server/prisma/schema.prisma "$tmp/prisma/schema.prisma"; cp server/prisma/migrations/migration_lock.toml "$tmp/prisma/migrations/"
for migration in server/prisma/migrations/[0-9]*; do name=${migration##*/}; if [[ "$name" < '20270111000000' ]]; then cp -r "$migration" "$tmp/prisma/migrations/"; fi; done
DATABASE_URL="$(url "$upgrade")" npx prisma migrate deploy --schema "$tmp/prisma/schema.prisma" >/dev/null
psql -X -v ON_ERROR_STOP=1 -d "$upgrade" -f server/sql/demo_seed.sql >/dev/null
psql -X -v ON_ERROR_STOP=1 -d "$upgrade" -c "UPDATE teams SET name='audit-existing-name' WHERE id='11111111-1111-4111-8111-111111111111'" >/dev/null
before=$(snapshot "$upgrade"); DATABASE_URL="$(url "$upgrade")" npx prisma migrate deploy --schema server/prisma/schema.prisma >/dev/null; after=$(snapshot "$upgrade"); [[ "$before" = "$after" ]] || { echo 'Upgrade preservation check failed' >&2; exit 1; }
DATABASE_URL="$(url "$upgrade")" npx prisma migrate status --schema server/prisma/schema.prisma >/dev/null
psql -X -v ON_ERROR_STOP=1 -d "$upgrade" -f server/sql/schema_smoke.sql >/dev/null
printf 'PASS: fresh migration, repeat seed without overwrite, representative late upgrade and schema smoke (local disposable databases only).\n'
