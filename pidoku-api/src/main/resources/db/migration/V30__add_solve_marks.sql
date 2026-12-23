-- What a supporter's kept solve needs to be judged as it was on the device they solved on, without
-- keeping their notes: when they filled in notes across the board, and which moves they said they
-- weren't stuck before. Null until they're known (every solve kept before this, and one whose notes
-- never reached the server), which is not the same as none.
ALTER TABLE attempt_placements
    -- [[from, to], ...]: each notes pass, first note to last, in ms of game time.
    ADD COLUMN notes_passes JSONB,
    -- [t, ...]: the times of the moves the player said they weren't stuck before.
    ADD COLUMN not_stuck    JSONB;
