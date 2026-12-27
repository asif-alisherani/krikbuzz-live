-- ISOLATED TEST DATABASES ONLY. Run by the schema owner AFTER migrations.
-- This changes database permissions but creates no users, passwords, or infrastructure.
-- Usage: psql -X -v ON_ERROR_STOP=1 -v runtime_role=kb_privtest_example -f infra/postgres-runtime-grants-isolated.sql
\if :{?runtime_role}
\else
\echo 'runtime_role must be provided; refusing.'
\quit 2
\endif
BEGIN;
SELECT set_config('krikbuzz.runtime_role', :'runtime_role', false);
DO $$
DECLARE r text := current_setting('krikbuzz.runtime_role'); bad boolean;
BEGIN
 IF current_database() !~ '^(kb_privtest_|krikbuzz_privtest_)' THEN RAISE EXCEPTION 'isolated privilege-test database required'; END IF;
 IF r !~ '^kb_privtest_[a-z0-9_]+$' THEN RAISE EXCEPTION 'isolated test role required'; END IF;
 IF r=current_user OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN RAISE EXCEPTION 'nonprivileged runtime login required'; END IF;
 IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles x ON x.oid=m.member WHERE x.rolname=r) THEN RAISE EXCEPTION 'runtime login must not inherit other roles'; END IF;
 IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles x ON x.oid=c.relowner WHERE n.nspname='public' AND x.rolname=r) OR EXISTS (SELECT 1 FROM pg_namespace n JOIN pg_roles x ON x.oid=n.nspowner WHERE n.nspname='public' AND x.rolname=r) THEN RAISE EXCEPTION 'runtime must not own schema objects'; END IF;
 SELECT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f') AND a.grantee=0) INTO bad;
 IF bad OR EXISTS (SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) a WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE') THEN RAISE EXCEPTION 'public schema privileges require operator review'; END IF;
 EXECUTE format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I',r);
 EXECUTE format('REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM %I',r);
 EXECUTE format('REVOKE ALL PRIVILEGES ON SCHEMA public FROM %I',r);
 EXECUTE format('GRANT USAGE ON SCHEMA public TO %I',r);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO %I',r);
 EXECUTE format('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO %I',r);
 EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM %I',r);
 EXECUTE format('REVOKE UPDATE,DELETE,TRUNCATE ON TABLE public.admin_audit_events,public.service_policy_audit,public.worker_control_audit,public.worker_supervisor_recovery_audit FROM %I',r);
END $$;
COMMIT;
