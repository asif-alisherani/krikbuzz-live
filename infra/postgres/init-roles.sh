#!/bin/sh
# Runs once on a fresh postgres volume (docker-entrypoint-initdb.d).
# Passwords come from the container environment; never echo them.
set -eu
psql -v ON_ERROR_STOP=1 \
  -v migrate_password="$MIGRATE_DB_PASSWORD" \
  -v api_password="$API_DB_PASSWORD" \
  -v worker_password="$WORKER_DB_PASSWORD" \
  -v target_db="$POSTGRES_DB" \
  -f /opt/krikbuzz/create-roles.sql \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"
