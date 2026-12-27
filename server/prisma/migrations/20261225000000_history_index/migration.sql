-- Additive index for completed-cycle history pagination; no rows are modified.
CREATE INDEX "ix_match_cycles_history" ON "match_cycles" ("match_id", "status", "ended_at" DESC, "cycle_no" DESC);
