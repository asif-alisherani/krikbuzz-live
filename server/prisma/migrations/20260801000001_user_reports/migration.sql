-- Additive fan reporting workflow: reports reference users, and optionally the
-- chat message that prompted the report (no FK: messages may be moderated away).
CREATE TABLE user_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  target_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  chat_message_id uuid,
  reason text NOT NULL CHECK (reason IN ('SPAM','HARASSMENT','HATE','OTHER')),
  details text,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REVIEWED','ACTIONED','DISMISSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_user_reports_status_created ON user_reports (status, created_at DESC);
CREATE INDEX ix_user_reports_target_created ON user_reports (target_user_id, created_at DESC);
