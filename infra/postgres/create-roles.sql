-- KrikBuzz Live least-privilege database roles.
-- Run as the PostgreSQL superuser (POSTGRES_USER). Passwords and the target
-- database are supplied as psql variables by infra/postgres/init-roles.sh:
--   psql -v ON_ERROR_STOP=1 \
--     -v migrate_password=... -v api_password=... -v worker_password=... \
--     -v target_db="$POSTGRES_DB" -f create-roles.sql
-- Idempotent: safe to re-run (also applies password rotation). Existing
-- deployments: run this once as superuser, then switch DATABASE_URL per
-- service as compose.deploy.yml does. Fresh volumes run it automatically
-- via /docker-entrypoint-initdb.d/20-roles.sh.
\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'krikbuzz_migrate') THEN
    CREATE ROLE krikbuzz_migrate LOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'krikbuzz_api') THEN
    CREATE ROLE krikbuzz_api LOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'krikbuzz_worker') THEN
    CREATE ROLE krikbuzz_worker LOGIN;
  END IF;
END $$;

ALTER ROLE krikbuzz_migrate PASSWORD :'migrate_password';
ALTER ROLE krikbuzz_api PASSWORD :'api_password';
ALTER ROLE krikbuzz_worker PASSWORD :'worker_password';

GRANT CONNECT ON DATABASE :"target_db" TO krikbuzz_migrate, krikbuzz_api, krikbuzz_worker;

-- Only the migrate role may create/alter schema objects (Prisma DDL).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO krikbuzz_migrate;
GRANT USAGE ON SCHEMA public TO krikbuzz_api, krikbuzz_worker;

-- Existing tables/sequences (covers rows created before roles existed).
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO krikbuzz_api, krikbuzz_worker;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO krikbuzz_api, krikbuzz_worker;

-- Future tables/sequences created by migrations inherit the same DML grants.
ALTER DEFAULT PRIVILEGES FOR ROLE krikbuzz_migrate IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO krikbuzz_api, krikbuzz_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE krikbuzz_migrate IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO krikbuzz_api, krikbuzz_worker;

-- The DML roles intentionally get no DDL, no ownership and no superuser rights.
