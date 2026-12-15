-- After v1: co-op parties (see V24). Everyone in the party fills the same boards together, one
-- puzzle after another. Co-op makes no attempts, so it stays off leaderboards, streaks and history:
-- its results are the party's own.
--
-- A shared board, one per party puzzle, made when the host starts. board is the digits placed so
-- far, givens included, one character per cell like puzzles.givens. Only correct digits are ever
-- written (CoopService checks each against the solution), so a filled cell is final and two
-- players placing at once can't conflict: the first one counts. version goes up with every digit,
-- so a poll can tell whether anything changed.
CREATE TABLE coop_boards (
    party_id     BIGINT      NOT NULL,
    position     SMALLINT    NOT NULL,
    board        TEXT        NOT NULL,
    version      INTEGER     NOT NULL DEFAULT 0,
    completed_at TIMESTAMPTZ,

    CONSTRAINT coop_boards_pkey PRIMARY KEY (party_id, position),
    CONSTRAINT coop_boards_puzzle_fkey FOREIGN KEY (party_id, position) REFERENCES party_puzzles (party_id, position),
    CONSTRAINT coop_boards_board_check CHECK (board ~ '^[0-9]+$')
);

-- Every digit a member tried on a shared board: correct ones that filled a cell (their part in the
-- solve) and wrong ones (their mistakes, which add to the team's time as on leaderboards).
CREATE TABLE coop_moves (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    party_id   BIGINT      NOT NULL,
    position   SMALLINT    NOT NULL,
    player_id  BIGINT      NOT NULL,
    cell       SMALLINT    NOT NULL,
    digit      SMALLINT    NOT NULL,
    correct    BOOLEAN     NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT coop_moves_board_fkey FOREIGN KEY (party_id, position) REFERENCES coop_boards (party_id, position),
    CONSTRAINT coop_moves_player_fkey FOREIGN KEY (player_id) REFERENCES players (id)
);

-- A party's moves (contributions), and deleting a player's.
CREATE INDEX coop_moves_party_idx ON coop_moves (party_id);
CREATE INDEX coop_moves_player_idx ON coop_moves (player_id);
