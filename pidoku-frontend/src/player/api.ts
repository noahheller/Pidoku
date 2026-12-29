import { requestAsPlayer } from '../api/http';
import { localDate } from '../game/daily';

/** The signed-in player (pidoku-api's PlayerResponse). */
export interface Player {
  id: number;
  /** Null until the player picks one. */
  displayName: string | null;
  /** What friends enter (or open as /f/{code}) to add this player. */
  friendCode: string;
  /** Who can see their profile. */
  profileVisibility: ProfileVisibility;
  /** Who can see their puzzle history on it. */
  historyVisibility: ProfileVisibility;
  createdAt: string;
  /** When they first supported Pidoku on Ko-fi (ISO timestamp); null if they don't have a supporter badge. */
  supporterSince: string | null;
  /** They've signed in with Google, which sending friend requests and hosting parties need. */
  google: boolean;
}

/** Who can see a player's profile (or their puzzle history on it): any player, only their friends, or no one else. */
export type ProfileVisibility = 'public' | 'friends' | 'private';

/** A single-use code to paste into a Ko-fi message (pidoku-api's SupporterCode). */
export interface SupporterCode {
  code: string;
  /** When it stops working (ISO timestamp). */
  expiresAt: string;
}

/** The player's run of consecutive dates with a solved daily (pidoku-api's Streak). */
export interface Streak {
  /** Ends today, or yesterday if today has no solve yet; 0 if neither has one. */
  current: number;
  best: number;
  solvedToday: boolean;
}

/** The signed-in player, signing them in (and creating the player) if needed. */
export async function fetchPlayer(signal?: AbortSignal): Promise<Player> {
  return requestAsPlayer<Player>('/api/players/me', { signal });
}

/**
 * Sets the name friends see. The server trims it and allows 1–40 characters.
 *
 * @throws ApiError with the server's reason (fit to show) if the name isn't allowed
 */
export async function updateDisplayName(displayName: string): Promise<Player> {
  return requestAsPlayer<Player>('/api/players/me', { method: 'PATCH', body: { displayName } });
}

/** Sets who can see the player's profile, or the puzzle history on it. */
export async function updateVisibility(change: { profileVisibility: ProfileVisibility } | { historyVisibility: ProfileVisibility }): Promise<Player> {
  return requestAsPlayer<Player>('/api/players/me', { method: 'PATCH', body: change });
}

/** The player's current and best streak, as of their own local date. */
export async function fetchStreak(signal?: AbortSignal, now: Date = new Date()): Promise<Streak> {
  return requestAsPlayer<Streak>(`/api/players/me/streak?today=${localDate(now)}`, { signal });
}

/**
 * A new single-use code for the player to paste into their Ko-fi message, replacing any they had.
 * The tip it comes with gives them a supporter badge.
 */
export async function createSupporterCode(): Promise<SupporterCode> {
  return requestAsPlayer<SupporterCode>('/api/players/me/supporter-code', { method: 'POST' });
}

/**
 * Deletes the signed-in player and everything the server keeps about them (attempts, friendships,
 * name). Use `deleteAccount` in api/auth.ts, which also deletes the sign-in.
 */
export async function deletePlayer(): Promise<void> {
  await requestAsPlayer<void>('/api/players/me', { method: 'DELETE' });
}

/**
 * Moves the anonymous player whose ID token this is into the signed-in Google player, after this
 * browser switched to a Google account that already had a player: its solves, streak and friends
 * come along, and it leaves the leaderboards.
 */
export async function mergeAnonymousPlayer(anonymousToken: string): Promise<void> {
  await requestAsPlayer<void>('/api/players/me/merge', { method: 'POST', body: { anonymousToken } });
}
