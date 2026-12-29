import { describe, expect, it } from 'vitest';
import type { FriendRequest } from './api';
import { friendsWith, withFriend, withoutRequest, withRequestTo } from './friends';

describe('friendsWith', () => {
  it('names up to two friends in common and counts the rest', () => {
    expect(friendsWith({ mutualFriends: 1, mutualNames: ['Ada'] })).toBe('Friends with Ada');
    expect(friendsWith({ mutualFriends: 2, mutualNames: ['Ada', 'Bea'] })).toBe('Friends with Ada and Bea');
    expect(friendsWith({ mutualFriends: 3, mutualNames: ['Ada', 'Bea'] })).toBe('Friends with Ada, Bea and 1 other');
    expect(friendsWith({ mutualFriends: 5, mutualNames: ['Ada'] })).toBe('Friends with Ada and 4 others');
  });

  it('only counts when none of them has a name', () => {
    expect(friendsWith({ mutualFriends: 1, mutualNames: [] })).toBe('1 friend in common');
    expect(friendsWith({ mutualFriends: 3, mutualNames: [] })).toBe('3 friends in common');
  });
});

describe("the player's friends and requests", () => {
  const ada = { id: 1, displayName: 'Ada', currentStreak: 3 };
  const bob = { id: 2, displayName: 'Bob', currentStreak: null };
  const request = (playerId: number): FriendRequest => ({ playerId, displayName: null, mutualFriends: 0, sentAt: '2026-12-01T12:00:00Z' });
  const lists = { friends: [ada], requests: { incoming: [request(2), request(3)], outgoing: [request(4)] } };
  const ids = (requests: FriendRequest[]) => requests.map((r) => r.playerId);

  it('makes a friend of someone whose request is accepted, once', () => {
    const { friends, requests } = withFriend(lists, bob);
    expect(friends).toEqual([ada, bob]);
    expect(ids(requests.incoming)).toEqual([3]);
    expect(ids(requests.outgoing)).toEqual([4]);
    expect(withFriend(lists, ada).friends).toEqual([ada]);
  });

  it('forgets a request that was declined or taken back', () => {
    expect(ids(withoutRequest(lists, 3).requests.incoming)).toEqual([2]);
    expect(withoutRequest(lists, 4).requests.outgoing).toEqual([]);
  });

  it('puts a request just sent first, but leaves one that was already waiting', () => {
    const { requests } = withRequestTo(lists, bob, new Date('2026-12-28T09:00:00Z'));
    expect(ids(requests.outgoing)).toEqual([2, 4]);
    expect(requests.outgoing[0].sentAt).toBe('2026-12-28T09:00:00.000Z');
    expect(withRequestTo(lists, { ...bob, id: 4 }).requests.outgoing).toEqual(lists.requests.outgoing);
  });
});
