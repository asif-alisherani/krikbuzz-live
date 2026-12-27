-- Extend existing teams/players without altering or replacing legacy identities.
ALTER TABLE teams
  ADD COLUMN city text,
  ADD COLUMN jersey_primary text,
  ADD COLUMN jersey_secondary text,
  ADD COLUMN description text,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN is_fictional_pool boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz(6) NOT NULL DEFAULT now();
ALTER TABLE players DROP CONSTRAINT ck_players_1;
ALTER TABLE players ADD CONSTRAINT ck_players_1 CHECK (batting_order BETWEEN 1 AND 18);
ALTER TABLE players
  ADD COLUMN jersey_number smallint,
  ADD COLUMN role text,
  ADD COLUMN batting_style text,
  ADD COLUMN bowling_style text,
  ADD COLUMN batting_skill smallint,
  ADD COLUMN bowling_skill smallint,
  ADD COLUMN fielding_skill smallint,
  ADD COLUMN aggression smallint,
  ADD COLUMN consistency smallint,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz(6) NOT NULL DEFAULT now(),
  ADD CONSTRAINT ck_player_jersey CHECK (jersey_number IS NULL OR jersey_number BETWEEN 1 AND 99),
  ADD CONSTRAINT ck_player_role CHECK (role IS NULL OR role IN ('BATTER','BOWLER','ALL_ROUNDER','WICKETKEEPER')),
  ADD CONSTRAINT ck_player_batting_style CHECK (batting_style IS NULL OR batting_style IN ('RIGHT_HANDED','LEFT_HANDED')),
  ADD CONSTRAINT ck_player_bowling_style CHECK (bowling_style IS NULL OR bowling_style IN ('NONE','RIGHT_ARM_FAST','RIGHT_ARM_MEDIUM','LEFT_ARM_FAST','LEFT_ARM_MEDIUM','OFF_SPIN','LEG_SPIN','LEFT_ARM_SPIN')),
  ADD CONSTRAINT ck_player_ratings CHECK ((batting_skill IS NULL OR batting_skill BETWEEN 0 AND 100) AND (bowling_skill IS NULL OR bowling_skill BETWEEN 0 AND 100) AND (fielding_skill IS NULL OR fielding_skill BETWEEN 0 AND 100) AND (aggression IS NULL OR aggression BETWEEN 0 AND 100) AND (consistency IS NULL OR consistency BETWEEN 0 AND 100));
CREATE UNIQUE INDEX uq_players_team_jersey ON players(team_id,jersey_number) WHERE jersey_number IS NOT NULL;
CREATE INDEX ix_teams_fictional_active ON teams(is_fictional_pool,is_active);
