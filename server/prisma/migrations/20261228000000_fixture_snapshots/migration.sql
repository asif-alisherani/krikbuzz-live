-- Additive fixture and lineup snapshots. Legacy cycles remain untouched.
ALTER TABLE players ADD CONSTRAINT uq_players_id_team UNIQUE (id, team_id);
CREATE TABLE match_cycle_teams (
  cycle_id uuid NOT NULL REFERENCES match_cycles(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  side smallint NOT NULL CHECK (side IN (1,2)),
  bats_first boolean NOT NULL,
  team_name_snapshot text NOT NULL CHECK (length(btrim(team_name_snapshot))>0),
  short_name_snapshot text NOT NULL CHECK (length(btrim(short_name_snapshot))>0),
  logo_url_snapshot text,
  PRIMARY KEY (cycle_id,team_id),
  UNIQUE (cycle_id,side),
  UNIQUE (cycle_id,bats_first)
);
CREATE TABLE match_fixture_details (
  cycle_id uuid PRIMARY KEY REFERENCES match_cycles(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  venue text NOT NULL CHECK (length(btrim(venue))>0),
  pitch text NOT NULL CHECK (pitch IN ('BALANCED','BATTING_FRIENDLY','PACE_FRIENDLY','SPIN_FRIENDLY','SLOW')),
  toss_winner_id uuid NOT NULL,
  toss_decision text NOT NULL CHECK (toss_decision IN ('BAT','BOWL')),
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT fk_fixture_toss_team FOREIGN KEY (cycle_id,toss_winner_id) REFERENCES match_cycle_teams(cycle_id,team_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE match_lineups (
  cycle_id uuid NOT NULL,
  team_id uuid NOT NULL,
  player_id uuid NOT NULL,
  batting_order smallint NOT NULL CHECK (batting_order BETWEEN 1 AND 11),
  bowling_order smallint CHECK (bowling_order BETWEEN 1 AND 5),
  is_captain boolean NOT NULL DEFAULT false,
  is_vice_captain boolean NOT NULL DEFAULT false,
  player_name_snapshot text NOT NULL CHECK (length(btrim(player_name_snapshot))>0),
  player_role_snapshot text NOT NULL CHECK (player_role_snapshot IN ('BATTER','BOWLER','ALL_ROUNDER','WICKETKEEPER')),
  jersey_number_snapshot smallint CHECK (jersey_number_snapshot BETWEEN 1 AND 99),
  batting_skill_snapshot smallint NOT NULL CHECK (batting_skill_snapshot BETWEEN 0 AND 100),
  bowling_skill_snapshot smallint NOT NULL CHECK (bowling_skill_snapshot BETWEEN 0 AND 100),
  fielding_skill_snapshot smallint NOT NULL CHECK (fielding_skill_snapshot BETWEEN 0 AND 100),
  aggression_snapshot smallint NOT NULL CHECK (aggression_snapshot BETWEEN 0 AND 100),
  consistency_snapshot smallint NOT NULL CHECK (consistency_snapshot BETWEEN 0 AND 100),
  CHECK (NOT (is_captain AND is_vice_captain)),
  PRIMARY KEY (cycle_id,team_id,batting_order),
  UNIQUE (cycle_id,player_id),
  CONSTRAINT fk_lineup_cycle_team FOREIGN KEY (cycle_id,team_id) REFERENCES match_cycle_teams(cycle_id,team_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_lineup_player_team FOREIGN KEY (player_id,team_id) REFERENCES players(id,team_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX uq_lineup_bowler_order ON match_lineups(cycle_id,team_id,bowling_order) WHERE bowling_order IS NOT NULL;
CREATE UNIQUE INDEX uq_lineup_captain ON match_lineups(cycle_id,team_id) WHERE is_captain;
CREATE UNIQUE INDEX uq_lineup_vice ON match_lineups(cycle_id,team_id) WHERE is_vice_captain;
CREATE FUNCTION prevent_fixture_snapshot_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Fixture snapshots are immutable' USING ERRCODE = '55000'; END; $$;
CREATE TRIGGER immutable_cycle_teams BEFORE UPDATE OR DELETE ON match_cycle_teams FOR EACH ROW EXECUTE FUNCTION prevent_fixture_snapshot_mutation();
CREATE TRIGGER immutable_fixture_details BEFORE UPDATE OR DELETE ON match_fixture_details FOR EACH ROW EXECUTE FUNCTION prevent_fixture_snapshot_mutation();
CREATE TRIGGER immutable_match_lineups BEFORE UPDATE OR DELETE ON match_lineups FOR EACH ROW EXECUTE FUNCTION prevent_fixture_snapshot_mutation();
