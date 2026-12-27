import { beforeEach, describe, expect, it } from 'vitest';
import { hasAccount, markHasAccount } from './account';
import { stubLocalStorage } from './testStorage';

let store: Map<string, string>;
beforeEach(() => {
  store = stubLocalStorage();
});

describe('hasAccount', () => {
  it('is false until this browser has signed in', () => {
    expect(hasAccount()).toBe(false);
    markHasAccount();
    expect(hasAccount()).toBe(true);
  });

  it('counts a player from before that was kept, who has a streak', () => {
    store.set('pidoku:streak', JSON.stringify({ current: 0, best: 4, solvedToday: false, asOf: '2026-11-20' }));
    expect(hasAccount()).toBe(true);
  });
});
