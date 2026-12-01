-- Exports puzzle and attempt data from prod for the difficulty analysis
-- (./gradlew :pidoku-engine:analyzePuzzles). Run from the repo root:
--
--   psql "<prod connection string>" -v ON_ERROR_STOP=1 -f analysis/export.sql
--
-- Read-only. Writes analysis/data/*.csv (gitignored). Exports internal player ids only: no
-- Firebase uids, display names, friend codes or supporter data.
\set ON_ERROR_STOP on
SET default_transaction_read_only = on;
\! mkdir -p analysis/data

-- Every puzzle (pool too, for the generator stats), with its daily date if it was one.
\copy (SELECT p.id, p.source, p.size, p.givens, p.solution, p.clue_count, p.difficulty, p.score, p.dependency, p.max_step_cost, p.bottleneck_steps, p.hardest_strategy, p.strategy_uses::text AS strategy_uses, p.engine_version, p.seed, p.created_at, d.puzzle_date AS daily_date FROM puzzles p LEFT JOIN daily_puzzles d ON d.puzzle_id = p.id ORDER BY p.id) TO 'analysis/data/puzzles.csv' WITH (FORMAT csv, HEADER)

-- Every attempt. Unfinished ones keep their last board, to see which move they stalled on.
\copy (SELECT a.id, a.player_id, a.puzzle_id, a.started_at, a.completed_at, a.elapsed_ms, a.active_ms, a.mistakes, a.hints_used, a.hint_penalty_ms, a.late, a.auto_notes_used, a.last_hint->>'key' AS last_hint_key, (CASE WHEN a.completed_at IS NULL THEN a.progress->'values' END)::text AS progress_values, (CASE WHEN a.completed_at IS NULL THEN a.progress->>'activeMs' END) AS progress_active_ms, a.progress_updated_at FROM attempts a ORDER BY a.id) TO 'analysis/data/attempts.csv' WITH (FORMAT csv, HEADER)

-- Abandon events (an attempt can have several).
\copy (SELECT id, player_id, puzzle_id, detail::text AS detail, created_at FROM events WHERE type = 'abandoned' ORDER BY id) TO 'analysis/data/abandoned.csv' WITH (FORMAT csv, HEADER)

-- Sanity counts, checked against the analysis summary.
SELECT (SELECT count(*) FROM puzzles) AS puzzles,
       (SELECT count(*) FROM attempts WHERE completed_at IS NOT NULL) AS solves,
       (SELECT count(*) FROM attempts WHERE completed_at IS NOT NULL AND active_ms IS NOT NULL) AS solves_with_active_ms,
       (SELECT count(DISTINCT puzzle_id) FROM attempts WHERE completed_at IS NOT NULL) AS puzzles_solved,
       (SELECT count(DISTINCT player_id) FROM attempts WHERE completed_at IS NOT NULL) AS players;
