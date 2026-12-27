import type { CompletionResult, Solve } from '../api/completions';
import type { GameState, SavedProgress } from '../game/game';
import { placementsOf, type MoveLog } from '../game/moveLog';
import type { PuzzleDef } from '../game/puzzleFile';
import type { TimeToBeat } from '../leaderboard/leaderboardStats';

/** What's decided about an attempt, the server's record of one go at a puzzle. {@link useAttempt} acts on it. */

/** What the server knows about this solve. */
export type Recorded =
  /** Not a puzzle from the API, or solved on an earlier visit without a saved result. */
  | { status: 'none' }
  | { status: 'saving' }
  /** The API has it: `elapsedMs` is the ranked time it saved (the game's timer). */
  | { status: 'recorded'; elapsedMs: number; late: boolean }
  /** Couldn't be sent yet; it's kept and sent when the connection comes back. */
  | { status: 'unsent' }
  /**
   * Will never be recorded: the attempt never started (no connection or no sign-in when the puzzle
   * was opened, so the server has no start time), or the API refused the solve.
   */
  | { status: 'unrecorded'; reason: 'not-started' | 'rejected' };

/**
 * Whether the puzzle waits on its start screen: a daily does, since it's ranked and its clock must start when
 * the player is ready, and so does a challenge (one with a time to beat). Not once it's under way in this browser.
 */
export function waitsForStart(puzzle: PuzzleDef, timeToBeat: TimeToBeat | null, saved: SavedProgress | null): boolean {
  return saved === null && (puzzle.dailyDate !== undefined || timeToBeat !== null);
}

/** What the server is told about a solve, but for its time: a race's is the server's own. */
export function solveOf({ values, mistakes, autoNotesUsed }: GameState, log: MoveLog | null): Omit<Solve, 'activeMs'> {
  // The digits go along; the server keeps them for a supporter.
  return { grid: values, mistakes, autoNotesUsed, ...(log ? placementsOf(log.events) : {}) };
}

/** What to tell the player about a solve that took `activeMs` on the game's timer, once it was sent. */
export function recordedAs(sent: CompletionResult, activeMs: number): Recorded {
  switch (sent.status) {
    case 'recorded': {
      // The game's timer is the ranked time; the server's wall-clock time only when it has none.
      const { activeMs: ranked, elapsedMs, late } = sent.attempt;
      return { status: 'recorded', elapsedMs: ranked ?? elapsedMs ?? activeMs, late };
    }
    case 'queued':
      // Kept and sent later: no server time to show yet.
      return { status: 'unsent' };
    default:
      // Never started, or refused: nothing will reach the server, so don't promise it will.
      return { status: 'unrecorded', reason: sent.status };
  }
}
