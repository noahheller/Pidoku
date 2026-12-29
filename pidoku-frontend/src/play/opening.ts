import type { PuzzleDef } from '../game/puzzleFile';
import type { TimeToBeat } from '../leaderboard/leaderboardStats';

/** How to open a puzzle besides which one it is. */
export interface PlayOptions {
  /** Played before and being started over: restart the server's clock on any unfinished attempt. */
  replay?: boolean;
  /** Shown above the board, e.g. "You've played every hard puzzle. Here's one again." */
  notice?: string | null;
  /**
   * Someone else's solve, for a puzzle opened from a challenge link or from their puzzle history:
   * the puzzle then waits on a start screen showing it, like a daily, so the race starts when the
   * player is ready. A daily shows it on its own start screen.
   */
  timeToBeat?: TimeToBeat | null;
}

/** Opens a puzzle: goes to its page, and puts it on Recent. */
export type OnPlay = (puzzle: PuzzleDef, options?: PlayOptions) => void;

/**
 * What opening a puzzle puts in the history entry, so that its page has it right away. A share link
 * opened cold has none of it, and the page fetches the puzzle.
 */
export interface OpenedPuzzle extends PlayOptions {
  puzzle: PuzzleDef;
}

/** Where a puzzle is played: its share link, or for one that only this browser has, an address that works here. */
export function puzzlePath(puzzle: Pick<PuzzleDef, 'id' | 'shareCode'>): string {
  return puzzle.shareCode ? `/p/${puzzle.shareCode}` : `/local/${encodeURIComponent(puzzle.id)}`;
}
