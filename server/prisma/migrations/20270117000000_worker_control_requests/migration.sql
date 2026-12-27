-- Draft durable request ledger. This migration does not install or enable a supervisor.
CREATE TABLE worker_control_requests (
 id uuid PRIMARY KEY,
 actor_id uuid NOT NULL,
 worker text NOT NULL CHECK (worker IN ('simulator','outbox','ai','push')),
 action text NOT NULL CHECK (action IN ('start','stop','restart')),
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 200 AND reason !~ '[[:cntrl:]]'),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CLAIMED','SUCCEEDED','FAILED','UNKNOWN','EXPIRED','DENIED')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 CHECK (expires_at > created_at)
);
CREATE INDEX ix_worker_control_pending ON worker_control_requests(created_at,id) WHERE status='PENDING';
CREATE TABLE worker_control_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES worker_control_requests(id),
 event text NOT NULL CHECK (event IN ('REQUESTED','CLAIMED','SUCCEEDED','FAILED','UNKNOWN','EXPIRED','DENIED')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE (request_id,event)
);
CREATE INDEX ix_worker_control_audit_time ON worker_control_audit(created_at DESC,id DESC);
CREATE FUNCTION reject_worker_control_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'worker control audit is append only'; END $$;
CREATE TRIGGER worker_control_audit_immutable BEFORE UPDATE OR DELETE ON worker_control_audit FOR EACH ROW EXECUTE FUNCTION reject_worker_control_audit_mutation();
CREATE TRIGGER worker_control_audit_no_truncate BEFORE TRUNCATE ON worker_control_audit FOR EACH STATEMENT EXECUTE FUNCTION reject_worker_control_audit_mutation();
