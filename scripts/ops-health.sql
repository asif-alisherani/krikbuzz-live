-- Read-only operational snapshot; run against a controlled environment with psql -X.
-- Expensive on very large datasets: review indexes and plans before scheduling.
\pset pager off
SELECT m.id,m.status,m.last_seq,
       max(b.seq) AS max_persisted_seq,max(b.created_at) AS last_ball_at,
       extract(epoch FROM (clock_timestamp()-max(b.created_at)))::integer AS seconds_since_ball
FROM matches m LEFT JOIN balls b ON b.match_id=m.id WHERE m.id='demo'
GROUP BY m.id,m.status,m.last_seq;

SELECT event_type, count(*) AS pending,
       min(created_at) AS oldest_pending_at,
       extract(epoch FROM (clock_timestamp()-min(created_at)))::integer AS oldest_age_seconds
FROM outbox_events WHERE dispatched_at IS NULL
GROUP BY event_type ORDER BY event_type;

-- Recent coverage is not a substitute for verifying every ball or provider quality.
SELECT count(*) AS balls_last_hour,
       count(*) FILTER (WHERE c.source='AI' AND c.ai_job_status='SUCCEEDED') AS ai_ready,
       count(*) FILTER (WHERE c.source='FALLBACK') AS fallback,
       count(*) FILTER (WHERE c.ball_id IS NULL) AS missing_commentary
FROM balls b LEFT JOIN commentary c ON c.ball_id=b.id
WHERE b.match_id='demo' AND b.created_at>=clock_timestamp()-interval '1 hour';

SELECT count(*) FILTER (WHERE delivered_at IS NULL AND failed_at IS NULL) AS pending_push,
       count(*) FILTER (WHERE failed_at IS NOT NULL) AS failed_push,
       min(available_at) FILTER (WHERE delivered_at IS NULL AND failed_at IS NULL) AS oldest_push_available_at
FROM push_deliveries;

-- Disk growth monitoring: take timestamped snapshots; measure against the actual plan limit.
SELECT clock_timestamp() AS observed_at,pg_database_size(current_database()) AS database_bytes,
       pg_size_pretty(pg_database_size(current_database())) AS database_size;
SELECT schemaname,relname,pg_total_relation_size(relid) AS total_bytes,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size,n_live_tup
FROM pg_stat_user_tables ORDER BY total_bytes DESC LIMIT 20;
SELECT last_error_code,count(*) AS jobs
FROM outbox_events WHERE event_type='COMMENTARY_REQUESTED' AND last_error_code IS NOT NULL
GROUP BY last_error_code ORDER BY jobs DESC;
