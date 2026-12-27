-- Additive: AI-written innings summary text. The innings_summaries table and
-- its highlights/status/source columns already exist from the initial schema;
-- only the prose columns were missing.
ALTER TABLE innings_summaries ADD COLUMN headline text;
ALTER TABLE innings_summaries ADD COLUMN summary_text text;
