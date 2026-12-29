import { requestAsPlayer } from '../api/http';
import { localDate } from '../game/daily';
import type { Difficulty } from '../game/difficulty';

/** A puzzle the player finished, a row of the stats page (pidoku-api's PlayerSolves.Solve). */
export interface StatsSolve {
  shareCode: string;
  difficulty: Difficulty;
  /** It is (or was) a date's daily. */
  daily: boolean;
  /** From the random pool, and never a daily. */
  random: boolean;
  /** Solved in a party race, on a clock that doesn't pause. */
  race: boolean;
  completedAt: string;
  /** The game's own timer, before penalties. */
  gameMs: number;
  mistakePenaltyMs: number;
  hintPenaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  autoNotes: boolean;
  /** How many digits the player had to write. */
  digits: number;
  /** Their first solve of the puzzle, which averages go by. Replays only count as time played. */
  counts: boolean;
}

/** Everything the stats page and the Lab work from (pidoku-api's PlayerSolves). */
export interface PlayerSolves {
  /** Gets the controls and the Lab. */
  supporter: boolean;
  currentStreak: number;
  bestStreak: number;
  /** Time on puzzles not finished, as last saved. */
  unfinishedMs: number;
  /** There are more solves than were sent; these are the latest. */
  truncated: boolean;
  /** Oldest first. */
  solves: StatsSolve[];
}

/** Every puzzle the signed-in player has finished. */
export async function fetchSolves(signal?: AbortSignal, now: Date = new Date()): Promise<PlayerSolves> {
  return requestAsPlayer<PlayerSolves>(`/api/players/me/stats/solves?today=${localDate(now)}`, { signal });
}

/** `[t, cell, digit, paceMs]`: a right digit, when it first went in, and the think it took (null when that isn't judged). */
export type DigitMove = [t: number, cell: number, digit: number, paceMs: number | null];

/** One of a supporter's kept solves, digit by digit (pidoku-api's PlayerDigits.Solve). */
export interface DigitSolve {
  difficulty: Difficulty;
  completedAt: string;
  size: number;
  /** It's known when they filled in notes across the board, so the paces leave that out. */
  notesKnown: boolean;
  /** Every cell they filled is in `moves`. */
  complete: boolean;
  moves: DigitMove[];
}

/** A supporter's kept solves, newest first, for the Lab. A 403 for anyone else. */
export async function fetchDigits(signal?: AbortSignal): Promise<{ solves: DigitSolve[] }> {
  return requestAsPlayer<{ solves: DigitSolve[] }>('/api/players/me/stats/digits', { signal });
}

/** A solve behind a pattern, to check it against (its breakdown is at `/p/{shareCode}/breakdown`). */
export interface PatternExample {
  shareCode: string;
  difficulty: Difficulty;
  completedAt: string;
}

/** What's known about one technique across a supporter's solves (pidoku-api's PlayerPatterns.Technique). */
export interface TechniquePattern {
  strategy: string;
  /** How often a digit of theirs needed it. */
  times: number;
  /** How many of those held them up, and how many they got past on their own; the rest are neither. */
  heldUp: number;
  own: number;
  /** In how many puzzles it came up. */
  puzzles: number;
  /** How often (0 to 1) techniques about as hard or harder held them up on puzzles like these; null for a win. */
  elsewhere: number | null;
  /** One or two solves in which it held them up, newest first; empty for a win. */
  examples: PatternExample[];
}

/** What a supporter's kept solves say about them, together (pidoku-api's PlayerPatterns). */
export interface PlayerPatterns {
  /** Solves read for this. */
  counted: number;
  /** Solves left out because it isn't known when the player filled in notes. */
  notesUnknown: number;
  /** The oldest solves, left out because time ran out. */
  unread: number;
  /** Some technique came up often enough to say anything; if not, both lists are empty because it's too early to tell. */
  enough: boolean;
  wins: TechniquePattern[];
  heldUpBy: TechniquePattern[];
}

/** The techniques that keep holding a supporter up, and those they get past on their own. A 403 for anyone else. */
export async function fetchPatterns(signal?: AbortSignal): Promise<PlayerPatterns> {
  return requestAsPlayer<PlayerPatterns>('/api/players/me/patterns', { signal });
}
