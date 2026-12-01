-- Practice mode: free lessons for each technique (bundled with the frontend), then "find the move"
-- drills, capped for players who aren't supporters (PracticeService).
--
-- A drill is a board taken from partway through a pool puzzle's solve, with the notes the
-- engine's solver had by then: the easiest move left on it needs the drill's technique (the
-- engine's DrillExtractor). Its solution is the puzzle's. strategy is the engine's StrategyEnum
-- name, checked by the API like puzzles.hardest_strategy, so a new technique needs no migration.
CREATE TABLE drills (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    puzzle_id      BIGINT      NOT NULL,
    -- The solver step of the puzzle's solve the board was taken at.
    step           INTEGER     NOT NULL,
    strategy       VARCHAR(32) NOT NULL,
    -- One character per cell, row-major, 0 for empty (like puzzles.givens).
    board          TEXT        NOT NULL,
    -- Each cell's candidates as a bitmask (bit 1 << digit), comma-separated, row-major; 0 for a
    -- filled cell. The encoding the frontend's notes and hints use.
    notes          TEXT        NOT NULL,
    empty_cells    INTEGER     NOT NULL,
    engine_version VARCHAR(32) NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT drills_puzzle_fkey FOREIGN KEY (puzzle_id) REFERENCES puzzles (id),
    CONSTRAINT drills_puzzle_step_key UNIQUE (puzzle_id, step)
);

-- Picking a drill of a technique.
CREATE INDEX drills_strategy_idx ON drills (strategy);

-- A player's go at a drill. strategy is the drill's, kept here for the one-open-drill rule and
-- the progress counts. outcome is null until the player gets it (CORRECT) or gives up (REVEALED).
CREATE TABLE drill_attempts (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    player_id   BIGINT      NOT NULL,
    drill_id    BIGINT      NOT NULL,
    strategy    VARCHAR(32) NOT NULL,
    started_at  TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    outcome     VARCHAR(16),
    -- Answers that weren't the technique's move: wrong ones and right-but-another-technique ones.
    wrong_tries INTEGER     NOT NULL DEFAULT 0,

    CONSTRAINT drill_attempts_player_fkey FOREIGN KEY (player_id) REFERENCES players (id),
    CONSTRAINT drill_attempts_drill_fkey FOREIGN KEY (drill_id) REFERENCES drills (id),
    CONSTRAINT drill_attempts_outcome_check CHECK (outcome IN ('CORRECT', 'REVEALED')),
    -- Unfinished attempts have neither, finished ones both.
    CONSTRAINT drill_attempts_finished_check CHECK ((finished_at IS NULL) = (outcome IS NULL)),
    CONSTRAINT drill_attempts_wrong_tries_check CHECK (wrong_tries >= 0)
);

-- At most one unfinished drill per technique: asking for one again returns it, so reloading the
-- page doesn't use up the day's drills.
CREATE UNIQUE INDEX drill_attempts_open_key ON drill_attempts (player_id, strategy) WHERE finished_at IS NULL;
-- Drills started in the last day (the cap), the drills a player has seen, and deleting a player's.
CREATE INDEX drill_attempts_player_started_idx ON drill_attempts (player_id, started_at);

-- The lessons a player has finished. Lessons themselves are bundled with the frontend.
CREATE TABLE lesson_completions (
    player_id    BIGINT      NOT NULL,
    strategy     VARCHAR(32) NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT lesson_completions_pkey PRIMARY KEY (player_id, strategy),
    CONSTRAINT lesson_completions_player_fkey FOREIGN KEY (player_id) REFERENCES players (id)
);
