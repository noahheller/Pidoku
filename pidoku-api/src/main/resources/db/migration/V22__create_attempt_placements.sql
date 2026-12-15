-- A supporter's solve, digit by digit, so "Your solve" (the puzzle breakdown compared with how the
-- player solved it) works on any device. Only the digits written, erased and the hint steps taken,
-- each with the game clock's time; no notes (the browser keeps those). Saved with the completion
-- (SolveLogService), at most one per player and puzzle (the latest solve), and pruned by the
-- nightly generator job: after a year, or 90 days once the player is no longer a supporter.
CREATE TABLE attempt_placements (
    attempt_id BIGINT      PRIMARY KEY,
    -- [[t, cell, digit], ...]: t in ms of game time, cell row-major, digit 0 for an erase.
    placements JSONB       NOT NULL,
    -- [t, ...]: when each hint step was taken.
    hints      JSONB       NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT attempt_placements_attempt_fkey FOREIGN KEY (attempt_id) REFERENCES attempts (id)
);

CREATE INDEX attempt_placements_created_at_idx ON attempt_placements (created_at);
