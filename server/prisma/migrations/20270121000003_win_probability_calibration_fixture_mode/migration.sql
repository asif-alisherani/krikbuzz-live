-- Additive: Platt-calibrated win-probability parameters fitted from recorded
-- completed cycles, and the singleton admin-controlled fixture mode setting
-- (fictional pool on/off) that overrides the simulator env/prior latch.
CREATE TABLE win_probability_calibrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  a double precision NOT NULL,
  b double precision NOT NULL,
  sample_size integer NOT NULL,
  buckets jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_win_probability_calibrations_created ON win_probability_calibrations (created_at DESC);

CREATE TABLE fixture_mode_settings (
  id integer PRIMARY KEY,
  fictional_enabled boolean NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL ON UPDATE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);
