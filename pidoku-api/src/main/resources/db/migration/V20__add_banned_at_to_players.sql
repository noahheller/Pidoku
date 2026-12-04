-- A shadow ban: a banned player's solves and profile are hidden from everyone but themselves, who
-- see the game as before. Set by hand (see docs/DEVELOPMENT.md); null for everyone else.
ALTER TABLE players ADD COLUMN banned_at TIMESTAMPTZ;
