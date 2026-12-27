CREATE TABLE worker_supervisor_recovery_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 prior_owner_id uuid NOT NULL,
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 200 AND reason !~ '[[:cntrl:]]'),
 unresolved_count integer NOT NULL CHECK (unresolved_count>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_worker_supervisor_recovery_time ON worker_supervisor_recovery_audit(created_at DESC,id DESC);
CREATE FUNCTION reject_worker_supervisor_recovery_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'supervisor recovery audit is append only'; END $$;
CREATE TRIGGER worker_supervisor_recovery_immutable BEFORE UPDATE OR DELETE ON worker_supervisor_recovery_audit FOR EACH ROW EXECUTE FUNCTION reject_worker_supervisor_recovery_mutation();
CREATE TRIGGER worker_supervisor_recovery_no_truncate BEFORE TRUNCATE ON worker_supervisor_recovery_audit FOR EACH STATEMENT EXECUTE FUNCTION reject_worker_supervisor_recovery_mutation();
