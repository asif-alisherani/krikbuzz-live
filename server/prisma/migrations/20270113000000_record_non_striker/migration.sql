-- New deliveries record the partner at the crease; legacy deliveries remain unknown.
ALTER TABLE balls ADD COLUMN non_striker_id uuid;
ALTER TABLE balls ADD CONSTRAINT fk_balls_non_striker FOREIGN KEY (non_striker_id) REFERENCES players(id) ON DELETE RESTRICT;
ALTER TABLE balls ADD CONSTRAINT ck_balls_distinct_batters CHECK (non_striker_id IS NULL OR non_striker_id <> batter_id);
