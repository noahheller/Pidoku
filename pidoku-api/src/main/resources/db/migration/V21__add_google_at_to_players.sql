-- When the API first saw the player signed in with Google (a token whose sign-in provider is
-- google.com); null for players who have only played anonymously. Leaderboards rank only players
-- with one, so a ban can't be dodged with a fresh anonymous account. Set by PlayerService on the
-- player's next request: the database can't tell who signed in with Google before this, so
-- existing Google players are marked as they come back.
ALTER TABLE players ADD COLUMN google_at TIMESTAMPTZ;
