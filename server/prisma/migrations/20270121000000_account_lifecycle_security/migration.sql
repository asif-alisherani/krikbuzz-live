-- Additive account lifecycle security: password reset tokens (hashed at rest),
-- per-token session revocation, and login lockout counters on the user row.
ALTER TABLE users ADD COLUMN password_changed_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN tokens_valid_after timestamptz;
ALTER TABLE users ADD COLUMN failed_login_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN account_locked_until timestamptz;
ALTER TABLE users ADD COLUMN deleted_at timestamptz;

CREATE TABLE login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL ON UPDATE RESTRICT,
  email_normalized text NOT NULL,
  success boolean NOT NULL,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_login_attempts_email_created ON login_attempts (email_normalized, created_at DESC);

CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_password_reset_tokens_user_created ON password_reset_tokens (user_id, created_at DESC);

CREATE TABLE user_session_revocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  jti text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_user_session_revocations_user_expiry ON user_session_revocations (user_id, expires_at);
