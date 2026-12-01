-- A drill the current engine no longer cuts from its puzzle (an engine change since it was cut).
-- DrillRefiller deletes such drills, but one a player has tried is kept for their attempts and
-- retired instead: it isn't handed out again or counted as available.
ALTER TABLE drills ADD COLUMN retired_at TIMESTAMPTZ;
