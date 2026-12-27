CREATE TABLE custom_match_polls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cycle_id uuid NOT NULL UNIQUE REFERENCES match_cycles(id) ON DELETE RESTRICT,
 question text NOT NULL CHECK (char_length(question) BETWEEN 5 AND 120),
 options jsonb NOT NULL CHECK (jsonb_typeof(options)='array' AND jsonb_array_length(options) BETWEEN 2 AND 4),
 updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE custom_match_poll_votes (
 poll_id uuid NOT NULL REFERENCES custom_match_polls(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 choice smallint NOT NULL CHECK (choice BETWEEN 0 AND 3),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (poll_id,user_id)
);
CREATE INDEX ix_custom_poll_votes_user ON custom_match_poll_votes(user_id);
