-- One replaceable reaction per fan per simulated match cycle; no free text.
CREATE TABLE match_reactions (
 cycle_id uuid NOT NULL REFERENCES match_cycles(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 reaction text NOT NULL CHECK (reaction IN ('CHEER','APPLAUSE','SURPRISE')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (cycle_id,user_id)
);
