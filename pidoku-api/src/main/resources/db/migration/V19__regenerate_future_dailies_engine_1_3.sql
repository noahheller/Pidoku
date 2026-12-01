-- Engine 1.3.0 adds the twin split (Easy tier), a technique only Pidoku has: a unit needs both its
-- 1s or 5s in three spots, and two of them can't both hold one, so the third does. It places a
-- digit, so the solver takes it before pairs and intersections, which changes how Hard puzzles are
-- solved and scored. Dailies already stored were made with engine 1.2.0, so the ones no one can
-- have been served yet are cleared and the next generator run fills them with the new engine.
-- (Practice drills need nothing here: DrillRefiller recuts every puzzle's drills when the engine
-- version changes.)
--
-- As in V5 and V10: the API serves a date from when it's today at UTC+14, i.e. from the day before
-- in UTC, so dates from two days after today in UTC haven't been served to anyone. Today's and
-- tomorrow's dailies are kept as they are; clearing tomorrow's would leave it empty at UTC+14 until
-- the nightly job (03:00 New York, 08:00 UTC) ran. That run always comes before the first cleared
-- date opens (10:00 UTC the next day), so no date goes without dailies.
--
-- Their puzzles go back to the random pool, as in V5, V7 and V10: none was ever served as a daily,
-- and each is still a valid puzzle of the difficulty it was labelled with when generated.
WITH cleared AS (
    DELETE FROM daily_puzzles
    WHERE puzzle_date >= (now() AT TIME ZONE 'UTC')::date + 2
    RETURNING puzzle_id
)
UPDATE puzzles SET source = 'POOL'
WHERE id IN (SELECT puzzle_id FROM cleared);
