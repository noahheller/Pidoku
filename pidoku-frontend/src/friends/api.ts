import { existingIdToken } from '../api/auth';
import { request, requestAsPlayer } from '../api/http';
import { localDate } from '../game/daily';

/** One of the player's friends (pidoku-api's Friend). */
export interface Friend {
  /** Their player id, for removing them. */
  id: number;
  displayName: string | null;
  /** Their current daily streak, as of the player's own date; null if it wasn't asked for. */
  currentStreak: number | null;
}

/** A friend request, to or from the player (pidoku-api's FriendRequestService.Request). */
export interface FriendRequest {
  /** The other player. */
  playerId: number;
  displayName: string | null;
  /** How many friends the two have in common. */
  mutualFriends: number;
  /** When it was sent (ISO timestamp). */
  sentAt: string;
}

/** The requests waiting for the player, and theirs still waiting (pidoku-api's FriendRequestService.FriendRequests). */
export interface FriendRequests {
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

/** Someone the player may know: a friend of their friends (pidoku-api's FriendRequestService.Suggestion). */
export interface FriendSuggestion {
  playerId: number;
  displayName: string | null;
  mutualFriends: number;
  /** Up to two of the friends in common, for "Friends with Ada and Bob". */
  mutualNames: string[];
}

/** What sending a request did (pidoku-api's FriendRequestService.SentRequest). */
export interface SentRequest {
  /** `sent`: waiting for them. `friends`: you're friends, because they'd asked first or already were. */
  status: 'sent' | 'friends';
  friend: Friend;
}

/** The player's friends, each with their current streak as of the player's own date. */
export async function fetchFriends(signal?: AbortSignal, now: Date = new Date()): Promise<Friend[]> {
  return requestAsPlayer<Friend[]>(`/api/friends?today=${localDate(now)}`, { signal });
}

/** The requests waiting for the player and the ones they sent. */
export async function fetchFriendRequests(signal?: AbortSignal): Promise<FriendRequests> {
  return requestAsPlayer<FriendRequests>('/api/friends/requests', { signal });
}

/**
 * How many friend requests are waiting for the player, for a badge. Never signs anyone in: 0 for
 * a browser with no account yet.
 */
export async function fetchIncomingRequestCount(signal?: AbortSignal): Promise<number> {
  const token = await existingIdToken();
  if (!token) return 0;
  return (await request<FriendRequests>('/api/friends/requests', { token, signal })).incoming.length;
}

/** Friends of the player's friends they may know, most friends in common first. */
export async function fetchFriendSuggestions(signal?: AbortSignal): Promise<FriendSuggestion[]> {
  return requestAsPlayer<FriendSuggestion[]>('/api/friends/suggestions', { signal });
}

/**
 * Asks a player, by id or by friend code, to be friends. Needs a Google sign-in.
 *
 * @throws ApiError with the server's reason (fit to show): 403 without Google, an unknown code, the player's own, too many today
 */
export async function sendFriendRequest(to: { playerId: number } | { friendCode: string }): Promise<SentRequest> {
  return requestAsPlayer<SentRequest>('/api/friends/requests', { method: 'POST', body: to });
}

/** Accepts the player's request: you're friends. Needs a Google sign-in. */
export async function acceptFriendRequest(playerId: number): Promise<Friend> {
  return requestAsPlayer<Friend>(`/api/friends/requests/${playerId}/accept`, { method: 'POST' });
}

/** Declines the player's request, or cancels the one sent to them. */
export async function removeFriendRequest(playerId: number): Promise<void> {
  await requestAsPlayer<void>(`/api/friends/requests/${playerId}`, { method: 'DELETE' });
}

/** Removes a friend, for both players. */
export async function removeFriend(friendId: number): Promise<void> {
  await requestAsPlayer<void>(`/api/friends/${friendId}`, { method: 'DELETE' });
}
