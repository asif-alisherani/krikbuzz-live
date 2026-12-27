-- Additive indexes for recorded player/team profile reads; no existing rows are rewritten.
CREATE INDEX IF NOT EXISTS ix_player_innings_stats_player_innings ON player_innings_stats (player_id, innings_id);
CREATE INDEX IF NOT EXISTS ix_match_lineups_player_cycle ON match_lineups (player_id, cycle_id);
CREATE INDEX IF NOT EXISTS ix_innings_batting_team_cycle ON innings (batting_team_id, cycle_id);
