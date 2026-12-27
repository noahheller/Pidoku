import { describe, expect, it } from 'vitest';
import { historyShownTo } from './visibility';

describe('historyShownTo', () => {
  it('is never wider than the profile it is on', () => {
    expect(historyShownTo('friends', 'public')).toBe('friends');
    expect(historyShownTo('private', 'public')).toBe('private');
    expect(historyShownTo('public', 'friends')).toBe('friends');
    expect(historyShownTo('public', 'public')).toBe('public');
    expect(historyShownTo('friends', 'private')).toBe('private');
  });
});
