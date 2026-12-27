-- Forward-only: legacy completed cycles remain untouched and use the existing derived leaderboard.
CREATE TABLE cycle_finalizations (
  cycle_id uuid PRIMARY KEY REFERENCES match_cycles(id) ON DELETE RESTRICT,
  match_id text NOT NULL,
  final_ball_seq bigint NOT NULL CHECK (final_ball_seq > 0),
  finalized_at timestamptz NOT NULL,
  FOREIGN KEY (cycle_id, match_id) REFERENCES match_cycles(id, match_id) ON DELETE RESTRICT,
  FOREIGN KEY (match_id, final_ball_seq) REFERENCES balls(match_id, seq) ON DELETE RESTRICT
);
CREATE TABLE cycle_leaderboard_snapshots (
  cycle_id uuid NOT NULL REFERENCES cycle_finalizations(cycle_id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  display_name text NOT NULL,
  rank bigint NOT NULL CHECK (rank > 0),
  total_points bigint NOT NULL CHECK (total_points >= 0),
  scored_predictions bigint NOT NULL CHECK (scored_predictions > 0),
  correct_predictions bigint NOT NULL CHECK (correct_predictions >= 0),
  PRIMARY KEY (cycle_id, user_id),
  UNIQUE (cycle_id, rank)
);
CREATE TABLE match_lifecycle_events (
  match_id text NOT NULL,
  ball_seq bigint NOT NULL,
  event_order smallint NOT NULL CHECK (event_order >= 0),
  event_type text NOT NULL CHECK (event_type IN ('MATCH_STARTED','INNINGS_STARTED','INNINGS_COMPLETED','MATCH_COMPLETED')),
  cycle_id uuid NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (match_id, ball_seq, event_order),
  FOREIGN KEY (match_id, ball_seq) REFERENCES balls(match_id, seq) ON DELETE RESTRICT,
  FOREIGN KEY (cycle_id, match_id) REFERENCES match_cycles(id, match_id) ON DELETE RESTRICT
);
CREATE TRIGGER lifecycle_events_append_only BEFORE UPDATE OR DELETE ON match_lifecycle_events FOR EACH ROW EXECUTE FUNCTION prevent_ball_mutation();
CREATE TRIGGER cycle_finalizations_append_only BEFORE UPDATE OR DELETE ON cycle_finalizations FOR EACH ROW EXECUTE FUNCTION prevent_ball_mutation();
CREATE TRIGGER cycle_leaderboard_snapshots_append_only BEFORE UPDATE OR DELETE ON cycle_leaderboard_snapshots FOR EACH ROW EXECUTE FUNCTION prevent_ball_mutation();
