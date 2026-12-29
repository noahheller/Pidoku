import { requestAsPlayer } from '../api/http';
import { toPuzzleDef, type ApiPuzzle } from '../api/puzzles';
import { localDate } from '../game/daily';
import type { Difficulty } from '../game/difficulty';
import type { PuzzleDef } from '../game/puzzleFile';
import type { ProfileVisibility } from '../player/api';

/** A player's stats (pidoku-api's PlayerProfile), from their first solve of each daily. */
export interface PlayerProfile {
  id: number;
  displayName: string | null;
  /** This is the signed-in player's own profile. */
  you: boolean;
  /** Who can see this profile. */
  visibility: ProfileVisibility;
  /** Who can see their puzzle history on it. */
  historyVisibility: ProfileVisibility;
  /** Whether this player may see that history (`fetchHistory`). */
  historyVisible: boolean;
  /** When you became friends (ISO timestamp); null if you aren't. */
  friendsSince: string | null;
  currentStreak: number;
  bestStreak: number;
  dailiesSolved: number;
  /** How many of those had no mistakes and no hints. */
  cleanSolves: number;
  /** Their fastest solve of each daily difficulty they've played, in ms with penalties included, easiest first. */
  bestTimes: Partial<Record<Difficulty, number>>;
  /** The last week of dailies, newest date first. `penaltyMs` is added for mistakes and hints. */
  recent: { date: string; difficulty: Difficulty; elapsedMs: number; penaltyMs: number; mistakes: number; hintsUsed: number; late: boolean }[];
  /** When they first supported Pidoku on Ko-fi (ISO timestamp); null if they don't have the badge. */
  supporterSince: string | null;
  /** The practice lessons they've finished, easiest technique first: badges on the profile. */
  lessons: { strategy: string; completedAt: string }[];
  /** The combo lessons (supporters only) they've finished, by technique, the same way. */
  combos: { strategy: string; completedAt: string }[];
}

/**
 * A player's profile (or the player's own), as of the player's own date.
 *
 * @throws ApiError 404 if there's no such player, or their profile isn't shown to this player
 */
export async function fetchProfile(playerId: number, signal?: AbortSignal, now: Date = new Date()): Promise<PlayerProfile> {
  return requestAsPlayer<PlayerProfile>(`/api/players/${playerId}/profile?today=${localDate(now)}`, { signal });
}

/** A first solve of a puzzle, as a player's history shows it (pidoku-api's PuzzleHistory.Solve). */
export interface HistorySolve {
  /** ISO timestamp. */
  completedAt: string;
  /** The game's time. */
  elapsedMs: number;
  /** Added for mistakes and hints; `elapsedMs` plus this is what leaderboards rank. */
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  autoNotesUsed: boolean;
  /** Sent late, so the time is partly what the player's device claimed. */
  late: boolean;
}

/** Someone else's first solve of a puzzle in a history: the player's own, or a friend's (pidoku-api's PuzzleHistory.OtherSolve). */
export interface OtherSolve {
  playerId: number;
  displayName: string | null;
  /** The signed-in player's own solve. */
  you: boolean;
  elapsedMs: number;
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  late: boolean;
}

/** One puzzle a player has solved (pidoku-api's PuzzleHistory.Entry). */
export interface HistoryEntry {
  puzzle: PuzzleDef;
  /** Their first solve: the one leaderboards rank. */
  solve: HistorySolve;
  /** The signed-in player's and their friends' first solves of it, fastest first; never the history's owner. */
  others: OtherSolve[];
}

/** One page of a player's puzzle history, newest solve first (pidoku-api's PuzzleHistory). */
export interface PuzzleHistory {
  entries: HistoryEntry[];
  /** There are older solves: ask again with `offset` moved past these. */
  hasMore: boolean;
}

/**
 * A page of the puzzles a player has solved (never unfinished ones), dailies and random ones,
 * newest first. `inCommon` keeps only those the signed-in player or a friend of theirs has solved too.
 *
 * @throws ApiError 404 if the profile or the history isn't shown to this player; 403 for someone
 *         else's when not signed in with Google
 */
export async function fetchHistory(playerId: number, { offset = 0, inCommon = false }: { offset?: number; inCommon?: boolean } = {}, signal?: AbortSignal): Promise<PuzzleHistory> {
  const query = [`offset=${offset}`, ...(inCommon ? ['inCommon=true'] : [])].join('&');
  const body = await requestAsPlayer<{ entries: (Omit<HistoryEntry, 'puzzle'> & { puzzle: ApiPuzzle })[]; hasMore: boolean }>(`/api/players/${playerId}/history?${query}`, { signal });
  return { entries: body.entries.map((e) => ({ ...e, puzzle: toPuzzleDef(e.puzzle) })), hasMore: body.hasMore };
}
