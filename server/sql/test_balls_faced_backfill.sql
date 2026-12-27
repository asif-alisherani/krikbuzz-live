-- Run only on a disposable test database after scorecard.integration.test.js.
-- Reproduces an old incorrect projection, tests the migration twice, then rolls back.
BEGIN;
CREATE TEMP TABLE backfill_fixture ON COMMIT DROP AS
SELECT b.innings_id,b.batter_id AS player_id
FROM balls b WHERE b.match_id LIKE 'scorecard-extras-%' AND b.extra_type='NO_BALL'
ORDER BY b.created_at DESC LIMIT 1;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM backfill_fixture) THEN RAISE EXCEPTION 'Run the no-ball scorecard integration test first'; END IF; END $$;
UPDATE player_innings_stats s SET balls_faced=0
FROM backfill_fixture f WHERE s.innings_id=f.innings_id AND s.player_id=f.player_id;
\ir ../prisma/migrations/20261223000000_fix_balls_faced/migration.sql
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM player_innings_stats s JOIN backfill_fixture f USING (innings_id,player_id) WHERE s.balls_faced=2 AND s.runs=4) THEN RAISE EXCEPTION 'Backfill did not reconstruct balls faced'; END IF;
END $$;
\ir ../prisma/migrations/20261223000000_fix_balls_faced/migration.sql
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM player_innings_stats s JOIN backfill_fixture f USING (innings_id,player_id) WHERE s.balls_faced=2 AND s.runs=4) THEN RAISE EXCEPTION 'Second backfill was not idempotent'; END IF;
END $$;
ROLLBACK;
