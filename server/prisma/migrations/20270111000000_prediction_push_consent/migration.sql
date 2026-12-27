ALTER TABLE user_preferences ADD COLUMN prediction_push_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE user_preferences ADD COLUMN prediction_push_enabled_at timestamptz;
ALTER TABLE user_preferences ADD CONSTRAINT ck_prediction_push_consent_timestamp CHECK ((prediction_push_enabled AND prediction_push_enabled_at IS NOT NULL) OR (NOT prediction_push_enabled AND prediction_push_enabled_at IS NULL));
ALTER TABLE push_subscriptions ADD COLUMN last_prediction_push_at timestamptz;
