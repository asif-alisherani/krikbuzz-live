-- Optional synthetic visual telemetry; old balls are left unchanged.
CREATE TABLE simulated_ball_visuals (
 ball_id uuid PRIMARY KEY REFERENCES balls(id) ON DELETE RESTRICT,
 version smallint NOT NULL DEFAULT 1 CHECK (version=1),
 shot_x double precision, shot_y double precision,
 fielders jsonb NOT NULL CHECK (jsonb_typeof(fielders)='array' AND jsonb_array_length(fielders)=11),
 CHECK ((shot_x IS NULL AND shot_y IS NULL) OR (shot_x BETWEEN -1 AND 1 AND shot_y BETWEEN -1 AND 1 AND shot_x*shot_x+shot_y*shot_y<=1.00001))
);
