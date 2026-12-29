import { existingIdToken } from '../api/auth';
import type { PuzzleDef } from '../game/puzzleFile';
import { fetchPuzzleLeaderboard } from '../leaderboard/api';
import { timeToBeat, type TimeToBeat } from '../leaderboard/leaderboardStats';
import { loadProgress } from '../storage/progress';

/**
 * The time to beat for a challenge link: someone else's solve of a shared puzzle that isn't a
 * daily (a daily has its own start screen and leaderboard). Null when there's none, when the
 * player has already started it here, or when the leaderboard can't be fetched: the puzzle then
 * just opens.
 */
export async function challengeFor(puzzle: PuzzleDef, signal?: AbortSignal): Promise<TimeToBeat | null> {
  if (puzzle.dailyDate || !puzzle.shareCode || loadProgress(puzzle.id) !== null) return null;
  const { shareCode } = puzzle;
  const board = (friendsOnly: boolean) => fetchPuzzleLeaderboard(shareCode, { friendsOnly, cleanOnly: false }, signal).catch(() => null);
  const [everyone, friends] = await Promise.all([
    board(false),
    // Friends only for a browser that's already signed in: no sign-in just to open a link.
    existingIdToken().then((token) => (token ? board(true) : null)),
  ]);
  return timeToBeat(everyone, friends);
}
