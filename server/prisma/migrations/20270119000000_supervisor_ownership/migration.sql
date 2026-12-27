-- Persistent dirty marker: an unclean owner cannot be automatically replaced.
CREATE TABLE worker_supervisor_ownership (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 dirty boolean NOT NULL DEFAULT false,
 owner_id uuid,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((dirty AND owner_id IS NOT NULL) OR (NOT dirty AND owner_id IS NULL))
);
INSERT INTO worker_supervisor_ownership(singleton) VALUES (true);
