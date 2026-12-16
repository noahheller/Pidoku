-- After v1: shared notes in co-op (PartyService, CoopService). The host can choose, in the lobby,
-- that a co-op party's notes are the team's: one set of notes per board that everyone sees and
-- edits, instead of each player's own.
ALTER TABLE parties ADD COLUMN shared_notes BOOLEAN NOT NULL DEFAULT false;

-- A board's shared notes, one bitmask per cell, comma-separated in row-major order (bit d set: digit
-- d is pencilled in, as in the frontend's game state). Null until someone first changes a note,
-- and always for a party without shared notes. notes_version goes up with every change, so a poll
-- can tell an older answer from a newer one. Each change says which digits were added to and
-- removed from a cell, so two players editing at once don't undo each other's notes.
ALTER TABLE coop_boards
    ADD COLUMN notes         TEXT,
    ADD COLUMN notes_version INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT coop_boards_notes_check CHECK (notes ~ '^[0-9]+(,[0-9]+)*$');
