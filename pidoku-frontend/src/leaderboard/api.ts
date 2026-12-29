import { idToken } from '../api/auth';
import { requestAsPlayer, withOptionalToken } from '../api/http';
import type { Difficulty } from '../game/difficulty';

/** One player's ranked solve of a puzzle (pidoku-api's Leaderboard.Entry). */
export interface LeaderboardEntry {
  /** 1 for the fastest; equal times share a rank. */
  rank: number;
  displayName: string | null;
  /** Their player id, if the player may open their profile; null otherwise. */
  profileId: number | null;
  /** The game's solve time (the server's for solves without one). */
  elapsedMs: number;
  /** Added to `elapsedMs` for mistakes and hints; the sum is what's ranked. */
  penaltyMs: number;
  mistakes: number;
  /** Hint steps revealed. */
  hintsUsed: number;
  /** The player used Auto notes (Expert and Fiendish). A marker only: no penalty, and it still ranks as clean. */
  autoNotesUsed: boolean;
  /** Sent late, so the time is partly what the player's device claimed. */
  late: boolean;
  /** The signed-in player's own solve. */
  you: boolean;
  /** The fastest solve with no mistakes and no hints on this board. */
  fastestClean: boolean;
  /** The player supports Pidoku on Ko-fi. Never affects the rank. */
  supporter: boolean;
  /** Their player id, to send them a friend request; only for viewers signed in with Google, never on their own entry. */
  playerId: number | null;
  /** They're one of the viewer's friends. */
  friend: boolean;
}

/** The fastest solves of one puzzle, a daily or any other (pidoku-api's Leaderboard). */
export interface Leaderboard {
  /** The date the puzzle is the daily for; null if it isn't a daily. */
  date: string | null;
  difficulty: Difficulty;
  /** The puzzle's share code. */
  shareCode: string;
  friendsOnly: boolean;
  /** Only solves with no mistakes and no hints are ranked. */
  cleanOnly: boolean;
  /** Solves that used Auto notes are ranked; when false only the viewer's own such solve is. */
  autoNotesShown: boolean;
  /** Everyone ranked, including those beyond `entries`. */
  total: number;
  /** The fastest, best first (at most 50). */
  entries: LeaderboardEntry[];
  /** The player's own entry, also when it's beyond `entries`; null if they haven't solved it. */
  you: LeaderboardEntry | null;
  /** The fastest solve with no mistakes and no hints, also when beyond `entries`; null if there's none. */
  fastestClean: LeaderboardEntry | null;
  /**
   * The viewer hasn't signed in with Google, so only they and their friends see their solve here:
   * leaderboards rank only Google accounts for everyone. False when signed out.
   */
  signInToRank: boolean;
}

/** Which leaderboard: whose times, and whether solves with mistakes count. */
export interface LeaderboardFilter {
  friendsOnly: boolean;
  /** Rank only solves with no mistakes. */
  cleanOnly: boolean;
  /** Also rank other players' solves that used Auto notes (hidden by default). Optional: false when left out. */
  autoNotes?: boolean;
}

/**
 * The fastest solves of one daily: overall, or only those with no mistakes. Sign-in is optional
 * for everyone's times (signed in, the player's own entry is marked), and needed for friends only.
 */
export async function fetchLeaderboard(date: string, difficulty: Difficulty, filter: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  return leaderboardAt(`/api/puzzles/daily/${encodeURIComponent(date)}/leaderboard`, [`difficulty=${encodeURIComponent(difficulty)}`], filter, signal);
}

/**
 * The fastest solves of any puzzle, by its share code: the board a challenge link shows. Ranked
 * and signed in like {@link fetchLeaderboard}.
 */
export async function fetchPuzzleLeaderboard(shareCode: string, filter: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  return leaderboardAt(`/api/puzzles/${encodeURIComponent(shareCode)}/leaderboard`, [], filter, signal);
}

async function leaderboardAt(path: string, params: string[], { friendsOnly, cleanOnly, autoNotes }: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  const query = [...params, ...(friendsOnly ? ['friends=true'] : []), ...(cleanOnly ? ['clean=true'] : []), ...(autoNotes ? ['autoNotes=true'] : [])].join('&');
  const url = query ? `${path}?${query}` : path;
  if (friendsOnly) return requestAsPlayer<Leaderboard>(url, { signal });
  return withOptionalToken<Leaderboard>(url, await idToken(), signal);
}
