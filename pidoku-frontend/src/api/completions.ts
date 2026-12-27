import { read, write } from '../storage/local';
import { completeAttempt, type Attempt } from './attempts';
import { isRefusedForGood } from './http';

/**
 * Tells the API a puzzle was solved, and keeps trying if it can't be told right now (offline, the
 * API down, sign-in failing): the solve is kept in localStorage and sent again by
 * `sendPendingCompletions`. The API ignores a completion it already has, so sending one twice is
 * harmless.
 *
 * The server times the solve from the attempt's start to when the completion arrives. A solve sent
 * later also says how long ago it happened (`lateByMs`), which the server takes off and marks the
 * solve as late, so a dropped connection doesn't cost the player their time.
 */

const PENDING_COMPLETIONS_KEY = 'pidoku:pending-completions';
/** Old solves are dropped beyond this, so storage can't grow without limit. */
const MAX_PENDING = 20;

/** What the game knows when the puzzle is solved. */
export interface Solve {
  grid: number[];
  mistakes: number;
  /** The game's own timer, which pauses while the tab is hidden. */
  activeMs: number;
  /** The player used Auto notes. */
  autoNotesUsed?: boolean;
  /** The digits written and erased, `[t, cell, digit]`, as this browser logged them (game/moveLog.ts). Kept for a supporter. */
  placements?: [number, number, number][];
  /** When hint steps were taken, on the game clock. */
  hints?: number[];
}

/** What became of a solve: only a queued one will still reach the server. */
export type CompletionResult =
  /** The API has it: the completed attempt, with the server's time. */
  | { status: 'recorded'; attempt: Attempt }
  /** Couldn't be sent now (offline, the API down, sign-in failing): kept and sent later. */
  | { status: 'queued' }
  /** Refused for good (an unknown attempt, a grid that isn't the solution): never recorded. */
  | { status: 'rejected' }
  /**
   * The attempt never started (offline or not signed in when the puzzle was opened), so the server
   * has no start time to measure from and there's nothing to send, now or later.
   */
  | { status: 'not-started' };

/** A solved puzzle the API hasn't been told about yet. */
export interface PendingCompletion {
  attemptId: number;
  grid: number[];
  mistakes: number;
  /** The game's own timer. Missing from solves saved before it was recorded. */
  activeMs?: number;
  /** When it was solved (Date.now()), so the API can take the delay off the time. Missing from solves saved before milestone 4. */
  solvedAt?: number;
  /** The player used Auto notes. */
  autoNotesUsed?: boolean;
  /** The solve's digits and hint times, as logged in this browser. */
  placements?: [number, number, number][];
  hints?: number[];
}

export function loadPendingCompletions(): PendingCompletion[] {
  const pending = read<PendingCompletion[]>(PENDING_COMPLETIONS_KEY);
  return Array.isArray(pending) ? pending : [];
}

export function savePendingCompletions(pending: PendingCompletion[]): void {
  write(PENDING_COMPLETIONS_KEY, pending);
}

/** Completes the attempt `started` resolves to, with the solved grid. */
export async function recordCompletion(started: Promise<Attempt | null>, solve: Solve, now: () => number = Date.now): Promise<CompletionResult> {
  const solvedAt = now();
  const attempt = await started;
  if (!attempt) return { status: 'not-started' };
  const completion: PendingCompletion = { attemptId: attempt.id, ...solve, solvedAt };
  const result = await send(completion);
  if (result === 'retry') {
    const others = loadPendingCompletions().filter((p) => p.attemptId !== completion.attemptId);
    savePendingCompletions([...others, completion].slice(-MAX_PENDING));
    return { status: 'queued' };
  }
  return result === 'rejected' ? { status: 'rejected' } : { status: 'recorded', attempt: result };
}

let sending = false;

/** Sends the solves saved by `recordCompletion`, keeping the ones that still can't be sent. */
export async function sendPendingCompletions(now: () => number = Date.now): Promise<void> {
  // One run at a time; and with nothing pending, don't sign in just to find that out.
  if (sending || loadPendingCompletions().length === 0) return;
  sending = true;
  try {
    for (const completion of loadPendingCompletions()) {
      // Older saved solves have no solvedAt; they're sent as before and timed until they arrive.
      const lateByMs = completion.solvedAt === undefined ? undefined : Math.max(0, now() - completion.solvedAt);
      if ((await send(completion, lateByMs)) === 'retry') continue;
      // Re-read before saving: a game finished meanwhile may have added to the list.
      savePendingCompletions(loadPendingCompletions().filter((p) => p.attemptId !== completion.attemptId));
    }
  } finally {
    sending = false;
  }
}

/** @param lateByMs left out for a completion sent as soon as the puzzle was solved */
async function send({ attemptId, grid, mistakes, activeMs, autoNotesUsed, placements, hints }: PendingCompletion, lateByMs?: number): Promise<Attempt | 'rejected' | 'retry'> {
  try {
    return await completeAttempt(attemptId, { grid, mistakes, activeMs, lateByMs, ...(autoNotesUsed ? { autoNotesUsed } : {}), ...(placements ? { placements, hints } : {}) });
  } catch (e) {
    // Refused for good: an unknown attempt, or a grid that isn't the solution.
    return isRefusedForGood(e) ? 'rejected' : 'retry';
  }
}
