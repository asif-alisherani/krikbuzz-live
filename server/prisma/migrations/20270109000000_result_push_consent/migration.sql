-- Separate, explicit result-notification consent; existing users are not opted in.
ALTER TABLE user_preferences ADD COLUMN result_push_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE user_preferences ADD COLUMN result_push_enabled_at timestamptz;
ALTER TABLE user_preferences ADD CONSTRAINT ck_result_push_consent_timestamp CHECK ((result_push_enabled AND result_push_enabled_at IS NOT NULL) OR (NOT result_push_enabled AND result_push_enabled_at IS NULL));
