-- Additive, private database storage. Existing users and avatar_url values are not backfilled.
CREATE TABLE fan_avatars (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  version uuid NOT NULL,
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 150000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
