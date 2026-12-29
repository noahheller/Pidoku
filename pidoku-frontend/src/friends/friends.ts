import type { Friend, FriendRequest, FriendSuggestion } from './api';

/** How someone the player may know is connected: "Friends with Ada and Bob", "Friends with Ada and 2 others". */
export function friendsWith({ mutualFriends, mutualNames }: Pick<FriendSuggestion, 'mutualFriends' | 'mutualNames'>): string {
  const others = mutualFriends - mutualNames.length;
  if (mutualNames.length === 0) return `${mutualFriends} friend${mutualFriends === 1 ? '' : 's'} in common`;
  if (others === 0) return `Friends with ${mutualNames.join(' and ')}`;
  return `Friends with ${mutualNames.join(', ')} and ${others} other${others === 1 ? '' : 's'}`;
}

/** "2 friends in common", or nothing when there are none. */
export function mutualLine(count: number): string | null {
  return count === 0 ? null : `${count} friend${count === 1 ? '' : 's'} in common`;
}

/** The player's friends, and the requests still waiting for an answer. */
export interface FriendLists {
  friends: Friend[];
  requests: { incoming: FriendRequest[]; outgoing: FriendRequest[] };
}

/** Once a request of theirs is accepted: a friend, and nothing left to answer. */
export function withFriend({ friends, requests }: FriendLists, friend: Friend): FriendLists {
  return {
    friends: friends.some((f) => f.id === friend.id) ? friends : [...friends, friend],
    requests: { ...requests, incoming: requests.incoming.filter((r) => r.playerId !== friend.id) },
  };
}

/** Once a request is declined, or taken back. */
export function withoutRequest({ friends, requests }: FriendLists, playerId: number): FriendLists {
  const others = (r: FriendRequest) => r.playerId !== playerId;
  return { friends, requests: { incoming: requests.incoming.filter(others), outgoing: requests.outgoing.filter(others) } };
}

/** Once a request is sent: listed first, or where it was if they'd already been asked. */
export function withRequestTo({ friends, requests }: FriendLists, to: Friend, now: Date = new Date()): FriendLists {
  if (requests.outgoing.some((r) => r.playerId === to.id)) return { friends, requests };
  const sent: FriendRequest = { playerId: to.id, displayName: to.displayName, mutualFriends: 0, sentAt: now.toISOString() };
  return { friends, requests: { ...requests, outgoing: [sent, ...requests.outgoing] } };
}
