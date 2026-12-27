import { existingIdToken, idToken } from '../api/auth';
import { request, withOptionalToken } from '../api/http';
import { toPuzzleDef, type ApiPuzzle } from '../api/puzzles';
import type { Difficulty } from '../game/difficulty';
import type { PuzzleDef } from '../game/puzzleFile';

/** A solve time on a daily card (pidoku-api's DailySummary.Time). */
export interface SummaryTime {
  displayName: string | null;
  /** The ranked time, with the penalties for mistakes and hints included. */
  elapsedMs: number;
  you: boolean;
}

/** One daily's numbers for its card on the home screen (pidoku-api's DailySummary.Daily). */
export interface DailyStats {
  difficulty: Difficulty;
  /** How many players have solved it. */
  solved: number;
  /** The fastest solve; null if no one has solved it. */
  fastest: SummaryTime | null;
  /** How many of the player's friends have solved it; null when signed out. */
  friendsSolved: number | null;
  /** The fastest solve by the player or a friend; null when signed out or none of them has. */
  friendsFastest: SummaryTime | null;
  /** The player's own first solve, from any device; null when signed out or not solved. */
  yours: YourSolve | null;
}

/** The player's own solve of a daily (pidoku-api's DailySummary.YourSolve). */
export interface YourSolve {
  /** The game's timer, penalties not included. */
  elapsedMs: number;
  mistakes: number;
  hintsUsed: number;
  hintPenaltyMs: number;
  autoNotesUsed: boolean;
  late: boolean;
}

/**
 * How many have solved each of a date's dailies and the fastest times. Friends' numbers come too
 * for a browser that has signed in before; a first-time visitor isn't signed in for this.
 */
export async function fetchDailySummary(date: string, signal?: AbortSignal): Promise<DailyStats[]> {
  const url = `/api/puzzles/daily/${encodeURIComponent(date)}/summary`;
  return (await withOptionalToken<{ date: string; dailies: DailyStats[] }>(url, await existingIdToken(), signal)).dailies;
}

/** A puzzle from the random endpoint. */
export interface RandomPuzzle {
  puzzle: PuzzleDef;
  /** The player has started every puzzle of this difficulty, so this is one they've played before. */
  repeat: boolean;
}

/**
 * A random puzzle. Signed in, the API skips puzzles the player has already started, and once
 * they've started them all says the one it sends is a `repeat`. Sign-in is optional here, so if
 * the token is refused the puzzle is fetched without it.
 */
export async function fetchRandom(difficulty: Difficulty, signal?: AbortSignal): Promise<RandomPuzzle> {
  const url = `/api/puzzles/random?difficulty=${encodeURIComponent(difficulty)}`;
  const unavailable = `There are no ${difficulty} puzzles ready right now. Try another difficulty or come back later.`;
  const body = await withOptionalToken<ApiPuzzle & { repeat?: boolean }>(url, await idToken(), signal, unavailable);
  return { puzzle: toPuzzleDef(body), repeat: body.repeat === true };
}

/** One of the player's recent puzzles (pidoku-api's RecentPuzzle). */
export interface RecentPuzzle {
  puzzle: PuzzleDef;
  /** False while there's an unfinished attempt at it. */
  completed: boolean;
  /** The solve's time, or the timer as last saved for an unfinished one; null if unknown. */
  timeMs: number | null;
  mistakes: number;
  /** What the leaderboards add to `timeMs` for its mistakes and hints. */
  penaltyMs: number;
  /** Auto notes was used on the attempt shown. */
  autoNotesUsed: boolean;
  /** ISO timestamp. */
  lastPlayedAt: string;
  /** Hint steps taken on the attempt shown. */
  hintsUsed: number;
  /** What those hint steps add (part of `penaltyMs`). */
  hintPenaltyMs: number;
  /** A solve that reached the server after it was made. */
  late: boolean;
}

/**
 * The player's last ten puzzles, unfinished first, from the server so they're the same on every
 * device. Null for a browser that has never signed in (it has no attempts to list); never signs
 * anyone in.
 */
export async function fetchRecent(signal?: AbortSignal): Promise<RecentPuzzle[] | null> {
  const token = await existingIdToken();
  if (!token) return null;
  const body = await request<(Omit<RecentPuzzle, 'puzzle'> & { puzzle: ApiPuzzle })[]>('/api/players/me/recent', { token, signal });
  return body.map((r) => ({ ...r, puzzle: toPuzzleDef(r.puzzle) }));
}
