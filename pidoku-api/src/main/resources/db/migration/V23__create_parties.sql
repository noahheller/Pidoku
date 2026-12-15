-- After v1: parties. A host opens a party and shares its link (/r/{code}); friends join it in a
-- lobby, and when the host starts it everyone gets the same 1 to 3 pool puzzles at the same
-- moment. In a race each player solves them on their own, timed by the wall clock from the shared
-- start, and the first to finish wins; in co-op (V24) they fill shared boards together.
--
-- Hosting needs a Google sign-in and is limited for players without a supporter badge
-- (PartyService.FREE_PARTIES per rolling week, counted by started_at), since a party's polling keeps
-- an instance busy for as long as it runs. Anyone can join.
--
-- Rollout: the previous API never reads these tables, and attempts.party_id is null for every
-- attempt it writes. An account deleted by the previous revision while traffic moves could fail
-- on the new foreign keys if it already joined a party (as for V15).
CREATE TABLE parties (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The link's code, from the share-code alphabet (ShareCodeGenerator).
    code        VARCHAR(8)  NOT NULL,
    mode        VARCHAR(8)  NOT NULL,
    -- Null once the host deleted their account.
    host_id     BIGINT,
    status      VARCHAR(10) NOT NULL DEFAULT 'LOBBY',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- When the host pressed Start: what the weekly limit counts.
    started_at  TIMESTAMPTZ,
    -- When the boards are shown, a countdown after started_at: every time is measured from here.
    starts_at   TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,

    CONSTRAINT parties_code_key UNIQUE (code),
    CONSTRAINT parties_host_fkey FOREIGN KEY (host_id) REFERENCES players (id),
    CONSTRAINT parties_mode_check CHECK (mode IN ('RACE', 'COOP')),
    CONSTRAINT parties_status_check CHECK (status IN ('LOBBY', 'RUNNING', 'FINISHED', 'CANCELLED')),
    CONSTRAINT parties_started_check CHECK ((started_at IS NULL) = (starts_at IS NULL)),
    CONSTRAINT parties_running_check CHECK (status IN ('LOBBY', 'CANCELLED') OR started_at IS NOT NULL),
    CONSTRAINT parties_finished_check CHECK ((status = 'FINISHED') = (finished_at IS NOT NULL))
);

-- One open lobby per host: opening another closes the old one.
CREATE UNIQUE INDEX parties_open_lobby_key ON parties (host_id) WHERE status = 'LOBBY';
-- The parties a host started in the last week (the limit), and a deleted host's parties.
CREATE INDEX parties_host_started_idx ON parties (host_id, started_at);

-- The party's puzzles, in order. The host picks each one's difficulty; the puzzle itself is picked
-- from the pool when the host starts, once it's known who's playing (preferring ones none of them
-- has seen). (puzzle_id, difficulty) references puzzles like daily_puzzles does, so they agree.
CREATE TABLE party_puzzles (
    party_id   BIGINT      NOT NULL,
    position   SMALLINT    NOT NULL,
    difficulty VARCHAR(16) NOT NULL,
    puzzle_id  BIGINT,

    CONSTRAINT party_puzzles_pkey PRIMARY KEY (party_id, position),
    CONSTRAINT party_puzzles_party_fkey FOREIGN KEY (party_id) REFERENCES parties (id),
    CONSTRAINT party_puzzles_puzzle_fkey FOREIGN KEY (puzzle_id, difficulty) REFERENCES puzzles (id, difficulty),
    CONSTRAINT party_puzzles_party_puzzle_key UNIQUE (party_id, puzzle_id),
    CONSTRAINT party_puzzles_position_check CHECK (position BETWEEN 1 AND 3)
);

CREATE TABLE party_members (
    party_id          BIGINT      NOT NULL,
    player_id         BIGINT      NOT NULL,
    joined_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Gave up once the party had started (a member leaving a lobby is deleted instead).
    left_at           TIMESTAMPTZ,
    -- A racer's live progress, as their game reports it: how many digits they've filled correctly
    -- on the puzzle at progress_position, and when they last reported (to show who's away).
    progress_position SMALLINT,
    progress_filled   SMALLINT,
    progress_at       TIMESTAMPTZ,

    CONSTRAINT party_members_pkey PRIMARY KEY (party_id, player_id),
    CONSTRAINT party_members_party_fkey FOREIGN KEY (party_id) REFERENCES parties (id),
    CONSTRAINT party_members_player_fkey FOREIGN KEY (player_id) REFERENCES players (id)
);

-- A player's parties, and deleting a player's memberships.
CREATE INDEX party_members_player_idx ON party_members (player_id);

-- A race's solves are ordinary attempts (on the puzzle's leaderboard and in history like any
-- other), tied to the party here; null for every other attempt. Their clock is the wall clock from
-- the party's start and never restarts (AttemptService).
ALTER TABLE attempts
    ADD COLUMN party_id BIGINT,
    ADD CONSTRAINT attempts_party_fkey FOREIGN KEY (party_id) REFERENCES parties (id);

CREATE INDEX attempts_party_idx ON attempts (party_id) WHERE party_id IS NOT NULL;
