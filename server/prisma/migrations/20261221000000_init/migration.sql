-- Canonical fresh PostgreSQL migration; apply with prisma migrate deploy.

-- SQL-only composite FKs and partial indexes are intentionally preserved here.

BEGIN;

CREATE TYPE user_role AS ENUM ('FAN', 'ADMIN');

CREATE TYPE match_status AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

CREATE TYPE result_type AS ENUM ('TEAM_A_WIN', 'TEAM_B_WIN', 'TIE');

CREATE TYPE over_status AS ENUM ('OPEN', 'STARTED', 'COMPLETE', 'VOID');

CREATE TYPE run_bucket AS ENUM ('LOW', 'MID', 'HIGH');

CREATE TYPE prediction_status AS ENUM ('PENDING', 'SCORED', 'VOID');

CREATE TYPE extra_type AS ENUM ('WIDE', 'NO_BALL');

CREATE TYPE wicket_type AS ENUM ('BOWLED', 'CAUGHT', 'LBW', 'STUMPED');

CREATE TYPE ai_status AS ENUM ('PENDING', 'READY', 'FAILED');

CREATE TYPE ai_source AS ENUM ('AI', 'FALLBACK');

CREATE TYPE job_status AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

CREATE TYPE ai_operation AS ENUM ('COMMENTARY', 'ASK', 'MODERATION', 'INNINGS_SUMMARY');

CREATE TYPE notification_type AS ENUM ('WICKET', 'PREDICTION_OPEN', 'PREDICTION_RESULT', 'INNINGS_END', 'MATCH_END');

CREATE TABLE users (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'FAN',
  is_active boolean NOT NULL DEFAULT true,
  avatar_url text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT uq_users_email_normalized UNIQUE (email_normalized),
  CONSTRAINT ck_users_1 CHECK (email_normalized = lower(btrim(email_normalized)) AND length(email_normalized) BETWEEN 3 AND 254),
  CONSTRAINT ck_users_2 CHECK (length(btrim(display_name)) BETWEEN 2 AND 80)
);

CREATE TABLE teams (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_name text NOT NULL,
  logo_url text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT teams_pkey PRIMARY KEY (id),
  CONSTRAINT uq_teams_short_name UNIQUE (short_name),
  CONSTRAINT ck_teams_1 CHECK (length(btrim(name)) > 0),
  CONSTRAINT ck_teams_2 CHECK (length(short_name) BETWEEN 2 AND 8)
);

CREATE TABLE players (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL,
  name text NOT NULL,
  batting_order smallint NOT NULL,
  avatar_url text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT players_pkey PRIMARY KEY (id),
  CONSTRAINT uq_players_team_id_batting_order UNIQUE (team_id, batting_order),
  CONSTRAINT ck_players_1 CHECK (batting_order BETWEEN 1 AND 11),
  CONSTRAINT ck_players_2 CHECK (length(btrim(name)) > 0)
);

CREATE TABLE matches (
  id text NOT NULL,
  team_a_id uuid NOT NULL,
  team_b_id uuid NOT NULL,
  status match_status NOT NULL DEFAULT 'SCHEDULED',
  overs_limit smallint NOT NULL DEFAULT 5,
  current_innings_id uuid,
  prediction_over_id uuid,
  last_seq bigint NOT NULL DEFAULT 0,
  last_innings_ordinal integer NOT NULL DEFAULT 0,
  next_ball_at timestamptz(6),
  version bigint NOT NULL DEFAULT 0,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT matches_pkey PRIMARY KEY (id),
  CONSTRAINT ck_matches_1 CHECK (team_a_id <> team_b_id),
  CONSTRAINT ck_matches_2 CHECK (overs_limit BETWEEN 1 AND 50),
  CONSTRAINT ck_matches_3 CHECK (last_seq >= 0 AND last_innings_ordinal >= 0 AND version >= 0)
);

CREATE TABLE match_cycles (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  cycle_no integer NOT NULL,
  overs_limit smallint NOT NULL,
  status match_status NOT NULL DEFAULT 'SCHEDULED',
  started_at timestamptz(6),
  ended_at timestamptz(6),
  winner_team_id uuid,
  result_type result_type,
  result_text text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT match_cycles_pkey PRIMARY KEY (id),
  CONSTRAINT uq_match_cycles_match_id_cycle_no UNIQUE (match_id, cycle_no),
  CONSTRAINT uq_match_cycles_id_match_id UNIQUE (id, match_id),
  CONSTRAINT ck_match_cycles_1 CHECK (cycle_no >= 1),
  CONSTRAINT ck_match_cycles_2 CHECK (overs_limit BETWEEN 1 AND 50),
  CONSTRAINT ck_match_cycles_3 CHECK (ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at)),
  CONSTRAINT ck_match_cycles_4 CHECK ((status = 'SCHEDULED' AND started_at IS NULL AND ended_at IS NULL AND result_type IS NULL AND winner_team_id IS NULL) OR (status = 'LIVE' AND started_at IS NOT NULL AND ended_at IS NULL AND result_type IS NULL AND winner_team_id IS NULL) OR (status = 'COMPLETED' AND started_at IS NOT NULL AND ended_at IS NOT NULL AND result_type IS NOT NULL AND ((result_type = 'TIE' AND winner_team_id IS NULL) OR (result_type IN ('TEAM_A_WIN','TEAM_B_WIN') AND winner_team_id IS NOT NULL))))
);

CREATE TABLE innings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  cycle_id uuid NOT NULL,
  innings_no smallint NOT NULL,
  ordinal integer NOT NULL,
  batting_team_id uuid NOT NULL,
  bowling_team_id uuid NOT NULL,
  status match_status NOT NULL DEFAULT 'SCHEDULED',
  runs integer NOT NULL DEFAULT 0,
  wickets smallint NOT NULL DEFAULT 0,
  legal_balls integer NOT NULL DEFAULT 0,
  target integer,
  striker_id uuid,
  non_striker_id uuid,
  bowler_id uuid,
  next_batter_index smallint NOT NULL DEFAULT 0,
  started_at timestamptz(6),
  ended_at timestamptz(6),
  CONSTRAINT innings_pkey PRIMARY KEY (id),
  CONSTRAINT uq_innings_cycle_id_innings_no UNIQUE (cycle_id, innings_no),
  CONSTRAINT uq_innings_match_id_ordinal UNIQUE (match_id, ordinal),
  CONSTRAINT uq_innings_id_match_id UNIQUE (id, match_id),
  CONSTRAINT ck_innings_1 CHECK (innings_no IN (1,2) AND ordinal >= 1),
  CONSTRAINT ck_innings_2 CHECK (batting_team_id <> bowling_team_id),
  CONSTRAINT ck_innings_3 CHECK (runs >= 0 AND wickets BETWEEN 0 AND 10 AND legal_balls >= 0),
  CONSTRAINT ck_innings_4 CHECK ((innings_no = 1 AND target IS NULL) OR (innings_no = 2 AND (target IS NULL OR target >= 1))),
  CONSTRAINT ck_innings_5 CHECK (striker_id IS NULL OR non_striker_id IS NULL OR striker_id <> non_striker_id),
  CONSTRAINT ck_innings_6 CHECK (next_batter_index BETWEEN 0 AND 11),
  CONSTRAINT ck_innings_7 CHECK (ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at)),
  CONSTRAINT ck_innings_8 CHECK ((status = 'SCHEDULED' AND started_at IS NULL AND ended_at IS NULL) OR (status = 'LIVE' AND started_at IS NOT NULL AND ended_at IS NULL) OR (status = 'COMPLETED' AND started_at IS NOT NULL AND ended_at IS NOT NULL))
);

CREATE TABLE overs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  innings_id uuid NOT NULL,
  over_no smallint NOT NULL,
  status over_status NOT NULL DEFAULT 'OPEN',
  bowler_id uuid,
  runs integer NOT NULL DEFAULT 0,
  legal_balls smallint NOT NULL DEFAULT 0,
  started_at timestamptz(6),
  completed_at timestamptz(6),
  actual_bucket run_bucket,
  CONSTRAINT overs_pkey PRIMARY KEY (id),
  CONSTRAINT uq_overs_innings_id_over_no UNIQUE (innings_id, over_no),
  CONSTRAINT uq_overs_id_innings_id UNIQUE (id, innings_id),
  CONSTRAINT uq_overs_id_bowler_id UNIQUE (id, bowler_id),
  CONSTRAINT ck_overs_1 CHECK (over_no >= 1 AND runs >= 0 AND legal_balls BETWEEN 0 AND 6),
  CONSTRAINT ck_overs_2 CHECK ((status = 'OPEN' AND legal_balls = 0 AND runs = 0 AND started_at IS NULL AND completed_at IS NULL AND actual_bucket IS NULL) OR (status = 'STARTED' AND legal_balls < 6 AND started_at IS NOT NULL AND completed_at IS NULL AND bowler_id IS NOT NULL AND actual_bucket IS NULL) OR (status = 'COMPLETE' AND legal_balls = 6 AND started_at IS NOT NULL AND completed_at IS NOT NULL AND actual_bucket IS NOT NULL AND bowler_id IS NOT NULL) OR (status = 'VOID' AND legal_balls < 6 AND completed_at IS NOT NULL AND actual_bucket IS NULL)),
  CONSTRAINT ck_overs_3 CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at),
  CONSTRAINT ck_overs_4 CHECK (status <> 'COMPLETE' OR actual_bucket = CASE WHEN runs <= 5 THEN 'LOW'::run_bucket WHEN runs <= 10 THEN 'MID'::run_bucket ELSE 'HIGH'::run_bucket END)
);

CREATE TABLE balls (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  innings_id uuid NOT NULL,
  over_id uuid NOT NULL,
  seq bigint NOT NULL,
  legal boolean NOT NULL,
  ball_in_over smallint NOT NULL,
  bat_runs smallint NOT NULL DEFAULT 0,
  extra_runs smallint NOT NULL DEFAULT 0,
  extra_type extra_type,
  wicket_type wicket_type,
  batter_id uuid NOT NULL,
  bowler_id uuid NOT NULL,
  dismissed_player_id uuid,
  score_after jsonb NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT balls_pkey PRIMARY KEY (id),
  CONSTRAINT uq_balls_match_id_seq UNIQUE (match_id, seq),
  CONSTRAINT ck_balls_1 CHECK (seq > 0 AND ball_in_over BETWEEN 1 AND 6),
  CONSTRAINT ck_balls_2 CHECK (bat_runs IN (0,1,2,3,4,6) AND extra_runs >= 0),
  CONSTRAINT ck_balls_3 CHECK ((legal AND extra_type IS NULL AND extra_runs = 0) OR (NOT legal AND extra_type IS NOT NULL AND ((extra_type = 'WIDE' AND extra_runs BETWEEN 1 AND 5 AND bat_runs = 0) OR (extra_type = 'NO_BALL' AND extra_runs = 1)))),
  CONSTRAINT ck_balls_4 CHECK ((wicket_type IS NULL AND dismissed_player_id IS NULL) OR (wicket_type IS NOT NULL AND dismissed_player_id IS NOT NULL AND dismissed_player_id = batter_id AND legal AND bat_runs = 0 AND extra_runs = 0)),
  CONSTRAINT ck_balls_5 CHECK (jsonb_typeof(score_after) = 'object' AND score_after ?& ARRAY['runs','wickets','legalBalls'])
);

CREATE TABLE player_innings_stats (
  innings_id uuid NOT NULL,
  player_id uuid NOT NULL,
  runs integer NOT NULL DEFAULT 0,
  balls_faced integer NOT NULL DEFAULT 0,
  fours integer NOT NULL DEFAULT 0,
  sixes integer NOT NULL DEFAULT 0,
  legal_balls_bowled integer NOT NULL DEFAULT 0,
  runs_conceded integer NOT NULL DEFAULT 0,
  wickets integer NOT NULL DEFAULT 0,
  maidens integer NOT NULL DEFAULT 0,
  dismissal_ball_id uuid,
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT player_innings_stats_pkey PRIMARY KEY (innings_id, player_id),
  CONSTRAINT ck_player_innings_stats_1 CHECK (runs >= 0 AND balls_faced >= 0 AND fours >= 0 AND sixes >= 0 AND legal_balls_bowled >= 0 AND runs_conceded >= 0 AND wickets >= 0 AND maidens >= 0),
  CONSTRAINT ck_player_innings_stats_2 CHECK (4*fours + 6*sixes <= runs),
  CONSTRAINT ck_player_innings_stats_3 CHECK (maidens * 6 <= legal_balls_bowled)
);

CREATE TABLE predictions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  over_id uuid NOT NULL,
  bucket run_bucket NOT NULL,
  status prediction_status NOT NULL DEFAULT 'PENDING',
  points smallint,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  settled_at timestamptz(6),
  CONSTRAINT predictions_pkey PRIMARY KEY (id),
  CONSTRAINT uq_predictions_user_id_over_id UNIQUE (user_id, over_id),
  CONSTRAINT ck_predictions_1 CHECK ((status = 'PENDING' AND points IS NULL AND settled_at IS NULL) OR (status = 'SCORED' AND points IS NOT NULL AND points IN (0,3,10) AND settled_at IS NOT NULL) OR (status = 'VOID' AND points IS NULL AND settled_at IS NOT NULL)),
  CONSTRAINT ck_predictions_2 CHECK (settled_at IS NULL OR settled_at >= created_at)
);

CREATE TABLE chat_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  user_id uuid NOT NULL,
  text text NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_pkey PRIMARY KEY (id),
  CONSTRAINT ck_chat_messages_1 CHECK (text = btrim(text) AND char_length(text) BETWEEN 1 AND 300)
);

CREATE TABLE commentary (
  ball_id uuid NOT NULL,
  text text,
  source ai_source,
  status ai_status NOT NULL DEFAULT 'PENDING',
  ai_job_status job_status NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT commentary_pkey PRIMARY KEY (ball_id),
  CONSTRAINT ck_commentary_1 CHECK (attempts >= 0),
  CONSTRAINT ck_commentary_2 CHECK ((status = 'READY' AND text IS NOT NULL AND length(btrim(text)) > 0 AND source IS NOT NULL) OR (status IN ('PENDING','FAILED') AND text IS NULL AND source IS NULL)),
  CONSTRAINT ck_commentary_3 CHECK (ai_job_status <> 'SUCCEEDED' OR (status = 'READY' AND source IS NOT NULL AND source = 'AI'))
);

CREATE TABLE innings_summaries (
  innings_id uuid NOT NULL,
  status ai_status NOT NULL DEFAULT 'PENDING',
  highlights jsonb,
  source ai_source,
  generated_at timestamptz(6),
  CONSTRAINT innings_summaries_pkey PRIMARY KEY (innings_id),
  CONSTRAINT ck_innings_summaries_1 CHECK ((status = 'READY' AND highlights IS NOT NULL AND CASE WHEN jsonb_typeof(highlights) = 'array' THEN jsonb_array_length(highlights) = 3 ELSE false END AND source IS NOT NULL AND generated_at IS NOT NULL) OR (status IN ('PENDING','FAILED') AND highlights IS NULL AND source IS NULL AND generated_at IS NULL))
);

CREATE TABLE outbox_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text NOT NULL,
  event_type text NOT NULL,
  ball_seq bigint,
  payload jsonb NOT NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  available_at timestamptz(6) NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  claimed_until timestamptz(6),
  claim_token uuid,
  dispatched_at timestamptz(6),
  last_error_code text,
  CONSTRAINT outbox_events_pkey PRIMARY KEY (id),
  CONSTRAINT uq_outbox_events_idempotency_key UNIQUE (idempotency_key),
  CONSTRAINT ck_outbox_events_1 CHECK (attempts >= 0 AND (ball_seq IS NULL OR ball_seq > 0) AND jsonb_typeof(payload) = 'object'),
  CONSTRAINT ck_outbox_events_2 CHECK ((claimed_until IS NULL) = (claim_token IS NULL)),
  CONSTRAINT ck_outbox_events_3 CHECK (dispatched_at IS NULL OR (claimed_until IS NULL AND claim_token IS NULL))
);

CREATE TABLE user_preferences (
  user_id uuid NOT NULL,
  wicket_notifications boolean NOT NULL DEFAULT false,
  prediction_notifications boolean NOT NULL DEFAULT true,
  match_notifications boolean NOT NULL DEFAULT true,
  reduce_motion boolean NOT NULL DEFAULT false,
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT user_preferences_pkey PRIMARY KEY (user_id)
);

CREATE TABLE user_notifications (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  match_id text,
  type notification_type NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  event_key text NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  read_at timestamptz(6),
  CONSTRAINT user_notifications_pkey PRIMARY KEY (id),
  CONSTRAINT uq_user_notifications_user_id_event_key UNIQUE (user_id, event_key),
  CONSTRAINT ck_user_notifications_1 CHECK (length(btrim(title)) > 0),
  CONSTRAINT ck_user_notifications_2 CHECK (read_at IS NULL OR read_at >= created_at)
);

CREATE TABLE push_subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth_secret text NOT NULL,
  expiration_at timestamptz(6),
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id),
  CONSTRAINT uq_push_subscriptions_endpoint UNIQUE (endpoint),
  CONSTRAINT ck_push_subscriptions_1 CHECK (length(endpoint) BETWEEN 1 AND 4096 AND length(p256dh) > 0 AND length(auth_secret) > 0)
);

CREATE TABLE ai_usage_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  match_id text,
  ball_id uuid,
  user_id uuid,
  operation ai_operation NOT NULL,
  model_name text NOT NULL,
  success boolean NOT NULL,
  latency_ms integer NOT NULL,
  input_tokens integer,
  output_tokens integer,
  error_code text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT ai_usage_logs_pkey PRIMARY KEY (id),
  CONSTRAINT ck_ai_usage_logs_1 CHECK (latency_ms >= 0 AND (input_tokens IS NULL OR input_tokens >= 0) AND (output_tokens IS NULL OR output_tokens >= 0))
);

ALTER TABLE players ADD CONSTRAINT fk_players_team_id FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE matches ADD CONSTRAINT fk_matches_team_a_id FOREIGN KEY (team_a_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE matches ADD CONSTRAINT fk_matches_team_b_id FOREIGN KEY (team_b_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE matches ADD CONSTRAINT fk_matches_current_innings_id FOREIGN KEY (current_innings_id) REFERENCES innings(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE matches ADD CONSTRAINT fk_matches_prediction_over_id FOREIGN KEY (prediction_over_id) REFERENCES overs(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE match_cycles ADD CONSTRAINT fk_match_cycles_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE match_cycles ADD CONSTRAINT fk_match_cycles_winner_team_id FOREIGN KEY (winner_team_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_cycle_id FOREIGN KEY (cycle_id) REFERENCES match_cycles(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_batting_team_id FOREIGN KEY (batting_team_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_bowling_team_id FOREIGN KEY (bowling_team_id) REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_striker_id FOREIGN KEY (striker_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_non_striker_id FOREIGN KEY (non_striker_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings ADD CONSTRAINT fk_innings_bowler_id FOREIGN KEY (bowler_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE overs ADD CONSTRAINT fk_overs_innings_id FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE overs ADD CONSTRAINT fk_overs_bowler_id FOREIGN KEY (bowler_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_innings_id FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_over_id FOREIGN KEY (over_id) REFERENCES overs(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_batter_id FOREIGN KEY (batter_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_bowler_id FOREIGN KEY (bowler_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE balls ADD CONSTRAINT fk_balls_dismissed_player_id FOREIGN KEY (dismissed_player_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_balls_innings_id_seq ON balls (innings_id, seq);

CREATE INDEX ix_balls_over_id_seq ON balls (over_id, seq);

CREATE INDEX ix_balls_innings_id_batter_id ON balls (innings_id, batter_id);

ALTER TABLE player_innings_stats ADD CONSTRAINT fk_player_innings_stats_innings_id FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE player_innings_stats ADD CONSTRAINT fk_player_innings_stats_player_id FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE player_innings_stats ADD CONSTRAINT fk_player_innings_stats_dismissal_ball_id FOREIGN KEY (dismissal_ball_id) REFERENCES balls(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE predictions ADD CONSTRAINT fk_predictions_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE predictions ADD CONSTRAINT fk_predictions_over_id FOREIGN KEY (over_id) REFERENCES overs(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_predictions_over_id_status ON predictions (over_id, status);

CREATE INDEX ix_predictions_user_id_created_at ON predictions (user_id, created_at);

ALTER TABLE chat_messages ADD CONSTRAINT fk_chat_messages_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE chat_messages ADD CONSTRAINT fk_chat_messages_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_chat_messages_match_id_created_at_id ON chat_messages (match_id, created_at, id);

ALTER TABLE commentary ADD CONSTRAINT fk_commentary_ball_id FOREIGN KEY (ball_id) REFERENCES balls(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE innings_summaries ADD CONSTRAINT fk_innings_summaries_innings_id FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE outbox_events ADD CONSTRAINT fk_outbox_events_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_outbox_events_match_id_created_at ON outbox_events (match_id, created_at);

ALTER TABLE user_preferences ADD CONSTRAINT fk_user_preferences_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE user_notifications ADD CONSTRAINT fk_user_notifications_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE user_notifications ADD CONSTRAINT fk_user_notifications_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_user_notifications_user_id_created_at_id ON user_notifications (user_id, created_at, id);

ALTER TABLE push_subscriptions ADD CONSTRAINT fk_push_subscriptions_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_push_subscriptions_user_id ON push_subscriptions (user_id);

ALTER TABLE ai_usage_logs ADD CONSTRAINT fk_ai_usage_logs_match_id FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ai_usage_logs ADD CONSTRAINT fk_ai_usage_logs_ball_id FOREIGN KEY (ball_id) REFERENCES balls(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ai_usage_logs ADD CONSTRAINT fk_ai_usage_logs_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX ix_ai_usage_logs_operation_created_at ON ai_usage_logs (operation, created_at);

CREATE INDEX ix_ai_usage_logs_match_id_created_at ON ai_usage_logs (match_id, created_at);

-- Additional ownership constraints not represented in Prisma relation fields.
ALTER TABLE innings ADD CONSTRAINT fk_innings_cycle_ownership FOREIGN KEY (cycle_id, match_id) REFERENCES match_cycles(id, match_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE matches ADD CONSTRAINT fk_matches_current_innings_ownership FOREIGN KEY (current_innings_id, id) REFERENCES innings(id, match_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE balls ADD CONSTRAINT fk_balls_innings_ownership FOREIGN KEY (innings_id, match_id) REFERENCES innings(id, match_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE balls ADD CONSTRAINT fk_balls_over_ownership FOREIGN KEY (over_id, innings_id) REFERENCES overs(id, innings_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE balls ADD CONSTRAINT fk_balls_over_bowler FOREIGN KEY (over_id, bowler_id) REFERENCES overs(id, bowler_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE outbox_events ADD CONSTRAINT fk_outbox_sequence FOREIGN KEY (match_id, ball_seq) REFERENCES balls(match_id, seq) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX uq_one_live_cycle_per_match ON match_cycles(match_id) WHERE status = 'LIVE';
CREATE UNIQUE INDEX uq_one_live_innings_per_match ON innings(match_id) WHERE status = 'LIVE';
CREATE UNIQUE INDEX uq_one_started_over_per_innings ON overs(innings_id) WHERE status = 'STARTED';
CREATE UNIQUE INDEX uq_one_open_over_per_innings ON overs(innings_id) WHERE status = 'OPEN';
CREATE UNIQUE INDEX uq_legal_over_slot ON balls(over_id, ball_in_over) WHERE legal;
CREATE INDEX ix_outbox_ready ON outbox_events(available_at, created_at) WHERE dispatched_at IS NULL;
-- Rank computation remains a derived read; no duplicated points balance.
CREATE VIEW cycle_leaderboard AS
SELECT i.cycle_id, i.match_id, p.user_id, SUM(p.points)::bigint AS total_points,
       count(*) AS scored_predictions, count(*) FILTER (WHERE p.points = 10) AS correct_predictions,
       row_number() OVER (PARTITION BY i.cycle_id ORDER BY SUM(p.points) DESC, p.user_id ASC) AS rank
FROM predictions p JOIN overs o ON o.id = p.over_id JOIN innings i ON i.id = o.innings_id
WHERE p.status = 'SCORED' GROUP BY i.cycle_id, i.match_id, p.user_id;

-- Prevent accidental rewrite / deletion of the replay log. Corrections require a new design.
CREATE FUNCTION prevent_ball_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Committed balls are append-only' USING ERRCODE = '55000'; END; $$;
CREATE TRIGGER balls_append_only BEFORE UPDATE OR DELETE ON balls FOR EACH ROW EXECUTE FUNCTION prevent_ball_mutation();
COMMIT;
