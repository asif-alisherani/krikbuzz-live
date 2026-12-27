-- Append-only administrative audit. No historical actions are fabricated.
CREATE TABLE admin_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  target_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  action text NOT NULL CHECK (action IN ('AVATAR_REMOVED')),
  target_version uuid NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_admin_audit_created ON admin_audit_events(created_at DESC,id DESC);
CREATE TRIGGER admin_audit_events_append_only BEFORE UPDATE OR DELETE ON admin_audit_events FOR EACH ROW EXECUTE FUNCTION prevent_ball_mutation();
