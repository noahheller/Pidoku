import type { FriendSuggestion } from '../api/client';

/** How someone the player may know is connected: "Friends with Ada and Bob", "Friends with Ada and 2 others". */
export function friendsWith({ mutualFriends, mutualNames }: Pick<FriendSuggestion, 'mutualFriends' | 'mutualNames'>): string {
  const others = mutualFriends - mutualNames.length;
  if (mutualNames.length === 0) return `${mutualFriends} friend${mutualFriends === 1 ? '' : 's'} in common`;
  if (others === 0) return `Friends with ${mutualNames.join(' and ')}`;
  return `Friends with ${mutualNames.join(', ')} and ${others} other${others === 1 ? '' : 's'}`;
}
