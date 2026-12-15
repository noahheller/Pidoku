-- Total hours players have spent on puzzles (daily and random), by the game's own timer.
--
-- Finished attempts: active_ms (the client's pause-aware timer, capped at wall-clock time), falling
-- back to elapsed_ms for solves recorded before active_ms existed (AttemptSql.GAME_MS).
-- Unfinished attempts: the timer from the last progress sync (progress ->> 'activeMs'); attempts that
-- never synced progress count as 0. Practice drills aren't included.
SELECT
    round(sum(game_ms) / 3600000.0, 1)                                     AS total_hours,
    round(sum(game_ms) FILTER (WHERE completed) / 3600000.0, 1)            AS finished_hours,
    round(sum(game_ms) FILTER (WHERE NOT completed) / 3600000.0, 1)        AS unfinished_hours,
    count(*) FILTER (WHERE completed)                                      AS finished_attempts,
    count(*) FILTER (WHERE NOT completed)                                  AS unfinished_attempts,
    count(DISTINCT player_id)                                              AS players
FROM (
    SELECT a.player_id,
           a.completed_at IS NOT NULL AS completed,
           CASE WHEN a.completed_at IS NOT NULL THEN COALESCE(a.active_ms, a.elapsed_ms)
                ELSE COALESCE((a.progress ->> 'activeMs')::bigint, 0) END AS game_ms
    FROM attempts a
) t;

-- Per player: the same hours for each player, most first.
SELECT
    t.player_id,
    p.display_name,
    round(sum(game_ms) / 3600000.0, 1)                                     AS total_hours,
    round(sum(game_ms) FILTER (WHERE completed) / 3600000.0, 1)            AS finished_hours,
    round(sum(game_ms) FILTER (WHERE NOT completed) / 3600000.0, 1)        AS unfinished_hours,
    count(*) FILTER (WHERE completed)                                      AS finished_attempts,
    count(*) FILTER (WHERE NOT completed)                                  AS unfinished_attempts
FROM (
    SELECT a.player_id,
           a.completed_at IS NOT NULL AS completed,
           CASE WHEN a.completed_at IS NOT NULL THEN COALESCE(a.active_ms, a.elapsed_ms)
                ELSE COALESCE((a.progress ->> 'activeMs')::bigint, 0) END AS game_ms
    FROM attempts a
) t
JOIN players p ON p.id = t.player_id
GROUP BY t.player_id, p.display_name
ORDER BY total_hours DESC NULLS LAST, t.player_id;
