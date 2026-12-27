-- Read-only report for an explicitly authorized staging DB; no account or message text.
-- Replace neither DB credentials nor private data in public evidence.
\set ON_ERROR_STOP on
\pset pager off
BEGIN READ ONLY;
-- Last 15 minutes: monitor results, never interpret a zero-ball interval as success.
WITH recent AS (
 SELECT b.seq,b.created_at,c.source,c.ai_job_status,
        lag(b.seq) OVER (ORDER BY b.seq) AS prev_seq,
        lag(b.created_at) OVER (ORDER BY b.seq) AS prev_time
 FROM balls b LEFT JOIN commentary c ON c.ball_id=b.id
 WHERE b.match_id='demo' AND b.created_at>=clock_timestamp()-interval '15 minutes'
)
SELECT count(*) AS balls, min(seq) AS first_seq,max(seq) AS last_seq,
 count(*) FILTER (WHERE prev_seq IS NOT NULL AND seq<>prev_seq+1) AS sequence_discontinuities,
 max(extract(epoch FROM created_at-prev_time)) AS max_transaction_timestamp_gap_seconds,
 count(*) FILTER (WHERE prev_time IS NOT NULL AND created_at-prev_time>interval '3 seconds') AS gaps_above_three_seconds,
 count(*) FILTER (WHERE source='AI' AND ai_job_status='SUCCEEDED') AS validated_ai,
 count(*) FILTER (WHERE source='FALLBACK') AS fallback,
 count(*) FILTER (WHERE source IS NULL) AS missing_commentary
FROM recent;
SELECT event_type,count(*) AS pending,min(created_at) AS oldest_pending
FROM outbox_events WHERE dispatched_at IS NULL AND event_type IN ('BALL_COMMITTED','COMMENTARY_REQUESTED') GROUP BY event_type ORDER BY event_type;
COMMIT;
-- Finite windows do not establish future uptime. Timestamp is transaction time, not exact commit time.
-- Coverage, moderation quality and cost require real-provider and dashboard checks separately.
