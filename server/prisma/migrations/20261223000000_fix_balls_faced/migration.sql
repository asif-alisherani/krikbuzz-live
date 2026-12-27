-- Balls faced include no-balls but exclude wides; overs count only legal balls.
-- Rebuild the projection from the append-only ball log, not from its old value.
-- Deploy with simulator workers stopped to prevent concurrent projection writes.
UPDATE player_innings_stats AS s
SET balls_faced = totals.faced
FROM (
  SELECT s0.innings_id, s0.player_id,
    COUNT(b.id) FILTER (WHERE b.extra_type IS DISTINCT FROM 'WIDE')::integer AS faced
  FROM player_innings_stats s0
  LEFT JOIN balls b ON b.innings_id=s0.innings_id AND b.batter_id=s0.player_id
  GROUP BY s0.innings_id,s0.player_id
) AS totals
WHERE s.innings_id=totals.innings_id AND s.player_id=totals.player_id
  AND s.balls_faced <> totals.faced;
