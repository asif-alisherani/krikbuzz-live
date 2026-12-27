ALTER TABLE custom_match_polls ADD COLUMN locked_at timestamptz;
UPDATE custom_match_polls p SET locked_at=now() WHERE EXISTS (SELECT 1 FROM custom_match_poll_votes v WHERE v.poll_id=p.id);
