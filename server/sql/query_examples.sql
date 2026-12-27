-- Reference SQL for application prepared statements. Bind $1, $2 etc.
-- Do not run this entire file as an unparameterized psql batch.
-- Ordered replay: $1 matchId, $2 since, $3 captured high-water, $4 page size.
SELECT b.*, o.over_no, i.ordinal AS innings_ordinal, mc.cycle_no,
       c.text AS commentary_text, c.source AS commentary_source
FROM balls b JOIN overs o ON o.id=b.over_id
JOIN innings i ON i.id=b.innings_id JOIN match_cycles mc ON mc.id=i.cycle_id
LEFT JOIN commentary c ON c.ball_id=b.id
WHERE b.match_id=$1 AND b.seq>$2 AND b.seq<=$3 ORDER BY b.seq LIMIT $4;

-- Leaderboard: $1 cycle UUID. bigint values must be safely serialized by the API.
SELECT l.rank, l.user_id, u.display_name, l.total_points, l.scored_predictions,
       l.correct_predictions
FROM cycle_leaderboard l JOIN users u ON u.id=l.user_id
WHERE l.cycle_id=$1 ORDER BY l.rank;

-- Top scorer: $1 innings UUID; deterministic numeric facts.
SELECT p.id,p.name,SUM(b.bat_runs)::integer AS runs
FROM balls b JOIN players p ON p.id=b.batter_id
WHERE b.innings_id=$1 GROUP BY p.id,p.name ORDER BY runs DESC,p.id LIMIT 1;

-- Chat keyset cursor: $1 matchId, $2 created_at, $3 message UUID, $4 limit.
SELECT c.id,c.text,c.created_at,u.display_name
FROM chat_messages c JOIN users u ON u.id=c.user_id
WHERE c.match_id=$1 AND (c.created_at,c.id)<($2::timestamptz,$3::uuid)
ORDER BY c.created_at DESC,c.id DESC LIMIT $4;

-- Lock order: both prediction and simulator use match then over in a transaction.
SELECT * FROM matches WHERE id=$1 FOR UPDATE;
SELECT * FROM overs WHERE id=$1::uuid FOR UPDATE;
-- Verify target belongs to this match and is eligible OPEN; do NOT accept late picks.

-- Claim outbox event(s): $1 limit, $2 lease duration seconds.
WITH candidates AS (
 SELECT id FROM outbox_events
 WHERE dispatched_at IS NULL AND available_at<=clock_timestamp()
 AND (claimed_until IS NULL OR claimed_until<=clock_timestamp())
 ORDER BY available_at,created_at FOR UPDATE SKIP LOCKED LIMIT $1
)
UPDATE outbox_events o SET claim_token=gen_random_uuid(),
 claimed_until=clock_timestamp()+make_interval(secs=>$2::double precision),attempts=attempts+1
FROM candidates c WHERE o.id=c.id RETURNING o.*;
-- Commit claim, publish outside transaction; confirm by matching $1 id/$2 claim token.
UPDATE outbox_events SET dispatched_at=clock_timestamp(),claimed_until=NULL,claim_token=NULL
WHERE id=$1::uuid AND claim_token=$2::uuid AND dispatched_at IS NULL;
-- Failure/backoff $3 seconds, $4 sanitized error code.
UPDATE outbox_events SET available_at=clock_timestamp()+make_interval(secs=>$3::double precision),
 claimed_until=NULL,claim_token=NULL,last_error_code=$4
WHERE id=$1::uuid AND claim_token=$2::uuid AND dispatched_at IS NULL;
