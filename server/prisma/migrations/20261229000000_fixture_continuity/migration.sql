-- Existing cycles remain legacy; no match, score, lineup or history rows are removed.
ALTER TABLE match_cycles ADD COLUMN rotation_mode text NOT NULL DEFAULT 'LEGACY';
ALTER TABLE match_cycles ADD CONSTRAINT ck_cycle_rotation_mode CHECK (rotation_mode IN ('LEGACY','ROTATED','FALLBACK_LEGACY','FALLBACK_REUSE'));
