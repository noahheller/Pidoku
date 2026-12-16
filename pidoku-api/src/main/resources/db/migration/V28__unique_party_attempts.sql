-- After v1: at most one attempt per player per puzzle of a party race. RaceService looks a racer's
-- attempt up by (player, puzzle, party) and the standings count one solve per puzzle, but nothing
-- held it to one: asking again for a solved puzzle could start a second attempt beside it, and
-- merging an anonymous account into a Google one that raced in the same party moved both
-- players' attempts onto one (both fixed with this index, in RaceService and
-- PlayerService.mergeAnonymous).
--
-- Duplicates already stored: an unfinished one beside a solve is deleted (its clock is the
-- party's, so it can't become an ordinary attempt, and it has no solve log). Of several solves the
-- first stays in the party; the others leave it but keep their place on the puzzle's leaderboard
-- and in history.
DELETE FROM attempts a
WHERE a.party_id IS NOT NULL AND a.completed_at IS NULL
  AND EXISTS (SELECT 1 FROM attempts b
              WHERE b.party_id = a.party_id AND b.player_id = a.player_id AND b.puzzle_id = a.puzzle_id
                AND b.completed_at IS NOT NULL);

UPDATE attempts a SET party_id = NULL
FROM (SELECT id, row_number() OVER (PARTITION BY party_id, player_id, puzzle_id ORDER BY completed_at, id) AS n
      FROM attempts WHERE party_id IS NOT NULL) d
WHERE a.id = d.id AND d.n > 1;

-- Rollout: the previous API inserts a race attempt only where it has none open, so it can only
-- break this index with a second attempt beside a solved one, a request it already failed (500).
-- A merge it runs while traffic moves can fail on this index, and works once retried on the new
-- revision.
CREATE UNIQUE INDEX attempts_party_puzzle_key ON attempts (party_id, player_id, puzzle_id) WHERE party_id IS NOT NULL;
