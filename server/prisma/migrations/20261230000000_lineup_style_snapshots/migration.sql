-- Existing immutable snapshots retain NULL: historical styles cannot be inferred safely.
ALTER TABLE match_lineups ADD COLUMN batting_style_snapshot text;
ALTER TABLE match_lineups ADD COLUMN bowling_style_snapshot text;
ALTER TABLE match_lineups ADD CONSTRAINT ck_lineup_batting_style CHECK (batting_style_snapshot IS NULL OR batting_style_snapshot IN ('RIGHT_HANDED','LEFT_HANDED'));
ALTER TABLE match_lineups ADD CONSTRAINT ck_lineup_bowling_style CHECK (bowling_style_snapshot IS NULL OR bowling_style_snapshot IN ('NONE','RIGHT_ARM_FAST','RIGHT_ARM_MEDIUM','LEFT_ARM_FAST','LEFT_ARM_MEDIUM','OFF_SPIN','LEG_SPIN','LEFT_ARM_SPIN'));
