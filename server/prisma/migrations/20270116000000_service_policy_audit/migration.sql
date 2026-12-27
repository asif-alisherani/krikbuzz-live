-- Desired policies only: workers do not read or act on them in this batch.
CREATE TABLE service_policies (
 service_key text PRIMARY KEY CHECK (service_key IN ('simulator','commentary','ask','moderation','summary','outbox','push')),
 desired_enabled boolean,
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid
);
INSERT INTO service_policies(service_key) VALUES ('simulator'),('commentary'),('ask'),('moderation'),('summary'),('outbox'),('push');
CREATE TABLE service_policy_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 service_key text NOT NULL CHECK (service_key IN ('simulator','commentary','ask','moderation','summary','outbox','push','unknown')),
 action text NOT NULL CHECK (action = 'SET_DESIRED'),
 outcome text NOT NULL CHECK (outcome IN ('APPLIED','DENIED_ROLE','DENIED_MODE','INVALID_INPUT','VERSION_CONFLICT','RATE_LIMITED')),
 requested_enabled boolean,
 previous_enabled boolean,
 expected_version integer,
 resulting_version integer,
 reason text CHECK (reason IS NULL OR (char_length(reason) BETWEEN 5 AND 200 AND reason !~ '[[:cntrl:]]')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_service_policy_audit_time ON service_policy_audit(created_at DESC,id DESC);
CREATE FUNCTION reject_service_policy_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'service policy audit is append only'; END $$;
CREATE TRIGGER service_policy_audit_immutable BEFORE UPDATE OR DELETE ON service_policy_audit FOR EACH ROW EXECUTE FUNCTION reject_service_policy_audit_mutation();
CREATE TRIGGER service_policy_audit_no_truncate BEFORE TRUNCATE ON service_policy_audit FOR EACH STATEMENT EXECUTE FUNCTION reject_service_policy_audit_mutation();
