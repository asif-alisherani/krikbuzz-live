-- Preserve the original migration checksum. This forward-only migration validates existing
-- data before adding match ownership for prediction-over pointers.
BEGIN;
ALTER TABLE overs ADD COLUMN match_id text;
UPDATE overs o SET match_id = i.match_id FROM innings i WHERE i.id = o.innings_id;
ALTER TABLE overs ALTER COLUMN match_id SET NOT NULL;
ALTER TABLE overs ADD CONSTRAINT uq_overs_id_match_id UNIQUE (id, match_id);
ALTER TABLE overs ADD CONSTRAINT fk_overs_innings_ownership
  FOREIGN KEY (innings_id, match_id) REFERENCES innings(id, match_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
-- This fails rather than silently changing data if an existing pointer is cross-match.
ALTER TABLE matches ADD CONSTRAINT fk_matches_prediction_over_ownership
  FOREIGN KEY (prediction_over_id, id) REFERENCES overs(id, match_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;
COMMIT;
