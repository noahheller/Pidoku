-- Practice hints: how many of a drill's hints (1 or 2, before Show me) the player looked at. A drill
-- solved after a hint counts as solved, but not as solved on the first try.
ALTER TABLE drill_attempts ADD COLUMN hints_used INTEGER NOT NULL DEFAULT 0;
