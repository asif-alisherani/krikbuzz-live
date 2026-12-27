-- Only a verified, model-selected presentation style is persisted; facts stay authoritative.
CREATE TABLE match_summary_styles (
 cycle_id uuid PRIMARY KEY REFERENCES match_cycles(id) ON DELETE RESTRICT,
 style text NOT NULL CHECK (style IN ('SCORES_FIRST','RESULT_FIRST')),
 generated_at timestamptz NOT NULL DEFAULT now()
);
-- Global across worker processes; operator-configured daily limit applies in UTC.
CREATE TABLE match_summary_daily_quota (
 utc_day date PRIMARY KEY,
 attempts integer NOT NULL CHECK (attempts >= 0)
);
