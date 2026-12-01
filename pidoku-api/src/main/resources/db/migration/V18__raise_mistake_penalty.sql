-- Mistakes now cost 12 s x mistakes squared (1 mistake 12 s, 2 make 48 s, 3 make 1:48, 4 make 3:12),
-- up from 5 s x mistakes squared (V12), so guessing costs more. Hints are unchanged.
--
-- penalty_ms is generated, so redefining it recomputes every row: past solves are repriced too,
-- and every leaderboard ranks by the one rule. Nothing indexes or references the column. The previous
-- API version still reads the column and only computes the mistake part itself for unfinished
-- attempts, so it keeps working while this deploys (it shows 5 s x mistakes² until it's replaced).
-- V15 to V17 are taken on the practice-mode branch.
ALTER TABLE attempts
    DROP COLUMN penalty_ms;

ALTER TABLE attempts
    ADD COLUMN penalty_ms BIGINT GENERATED ALWAYS AS (mistakes::BIGINT * mistakes * 12000 + hint_penalty_ms) STORED;
