-- A simulated match can end in a tie; make that a distinct poll option.
ALTER TABLE match_poll_votes DROP CONSTRAINT match_poll_votes_choice_check;
ALTER TABLE match_poll_votes ADD CONSTRAINT match_poll_votes_choice_check CHECK (choice IN ('FIRST','SECOND','TIE'));
