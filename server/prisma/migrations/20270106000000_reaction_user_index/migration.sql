-- Allows bounded per-user reaction deletion without scanning all match cycles.
CREATE INDEX ix_match_reactions_user_cycle ON match_reactions(user_id,cycle_id);
