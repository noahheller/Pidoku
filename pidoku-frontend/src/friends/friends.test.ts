import { describe, expect, it } from 'vitest';
import { friendsWith } from './friends';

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
