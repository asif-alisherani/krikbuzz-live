-- One replaceable fixed poll vote per fan and cycle. No user-supplied text.
CREATE TABLE match_poll_votes (
 cycle_id uuid NOT NULL REFERENCES match_cycles(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 choice text NOT NULL CHECK (choice IN ('FIRST','SECOND')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(cycle_id,user_id)
);
CREATE INDEX ix_match_poll_votes_user_cycle ON match_poll_votes(user_id,cycle_id);
