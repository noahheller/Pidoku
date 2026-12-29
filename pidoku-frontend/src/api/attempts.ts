import type { Hint } from '../game/hints';
import { cachedIdToken } from './auth';
import { ApiError, request, requestAsPlayer, requireToken } from './http';

/** One go at a puzzle, timed by the server (pidoku-api's AttemptResponse). */
export interface Attempt {
  id: number;
  puzzleId: number;
  /** ISO timestamps; `completedAt` and `elapsedMs` are null until the attempt is completed. */
  startedAt: string;
  completedAt: string | null;
  elapsedMs: number | null;
  mistakes: number;
  /** Hint steps revealed. */
  hintsUsed: number;
  /** Time added for hints so far. */
  hintPenaltyMs: number;
  /** What leaderboards add to the time: 12 s x recorded mistakes² plus `hintPenaltyMs`. */
  penaltyMs: number;
  /** The client's own timer as sent on completion; null if it wasn't sent. */
  activeMs: number | null;
  /** The completion was sent some time after the solve, and the server took that delay off. */
  late: boolean;
  /** The board as last saved from any device (see `saveProgress`), or null if none was. */
  progress: AttemptProgress | null;
  /** When the server got `progress` (ISO timestamp), so a device can tell whose copy is newer. */
  progressUpdatedAt: string | null;
  /** The player used Auto notes during the attempt. */
  autoNotesUsed: boolean;
}

/** An unfinished board, so it follows the player to another device (pidoku-api's AttemptProgress). */
export interface AttemptProgress {
  values: number[];
  /** Bitmasks: bit (1 << d) for digit d. */
  notes: number[];
  mistakes: number;
  /** The game's timer so far. */
  activeMs: number;
}

/** What the game reports when a puzzle is solved. */
export interface Completion {
  /** The finished grid, flat and row-major. */
  grid: number[];
  mistakes: number;
  /** The game's own timer, which pauses while the tab is hidden. */
  activeMs?: number;
  /** How long ago the puzzle was solved, for a completion that couldn't be sent at the time. */
  lateByMs?: number;
  /** The player used Auto notes. */
  autoNotesUsed?: boolean;
  /** The solve's digits, `[t, cell, digit]` (0 for an erase), on the game clock; kept for a supporter. */
  placements?: [number, number, number][];
  /** When hint steps were taken, on the game clock. */
  hints?: number[];
}

/**
 * Tells the API the player has opened a puzzle, which starts the server's clock on it. Returns
 * the player's unfinished attempt, so opening the puzzle again continues the same one.
 *
 * @param restart true when the player restarted the puzzle, which starts that attempt's clock again
 * @throws ApiError if the player couldn't be signed in or the API refused
 */
export async function startAttempt(puzzleId: number, restart = false): Promise<Attempt> {
  const body = restart ? { puzzleId, restart: true } : { puzzleId };
  return requestAsPlayer<Attempt>('/api/attempts', { method: 'POST', body });
}

/** Completes an attempt with the solved grid. The returned `elapsedMs` is the server-measured solve time. */
export async function completeAttempt(attemptId: number, completion: Completion, signal?: AbortSignal): Promise<Attempt> {
  return requestAsPlayer<Attempt>(`/api/attempts/${attemptId}/complete`, { method: 'POST', body: completion, signal });
}

/**
 * The next hint step for the board: the next step of the same move as last time, or the first
 * step of a new one. Charged to the attempt (see the leaderboard penalties).
 *
 * @throws ApiError 422 if the board has wrong digits, 409 if there's nothing to hint
 */
export async function fetchHint(attemptId: number, board: { values: number[]; notes: number[] }, signal?: AbortSignal): Promise<Hint> {
  return requestAsPlayer<Hint>(`/api/attempts/${attemptId}/hint`, { method: 'POST', body: board, signal });
}

/**
 * Saves an unfinished attempt's board, so the player can carry on from it on another device.
 *
 * @param keepalive for a save sent as the page is hidden or closed: the request outlives the page,
 *        and uses the token already at hand (nothing is sent if there isn't one)
 * @throws ApiError if it couldn't be saved
 */
export async function saveProgress(attemptId: number, progress: AttemptProgress & { autoNotesUsed: boolean }, keepalive = false): Promise<void> {
  const token = keepalive ? cachedIdToken() : await requireToken();
  if (!token) throw new ApiError("Couldn't sign you in, so this game isn't being saved.", null);
  await request<void>(`/api/attempts/${attemptId}/progress`, { method: 'PUT', body: progress, token, keepalive });
}
