import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markHasAccount } from '../storage/account';
import { stubLocalStorage } from '../storage/testStorage';
import { isTutorialSeen, markTutorialSeen } from './storage';

let store: Map<string, string>;
beforeEach(() => {
  store = stubLocalStorage();
});

describe('isTutorialSeen', () => {
  it('is false for a new visitor, until they finish or skip it', () => {
    store.set('pidoku:cosmetics', '{}');
    expect(isTutorialSeen()).toBe(false);
    markTutorialSeen();
    expect(isTutorialSeen()).toBe(true);
  });

  it('counts anyone who has signed in, or has a puzzle under way', () => {
    markHasAccount();
    expect(isTutorialSeen()).toBe(true);
    store.clear();
    store.set('pidoku:progress:api-ABC', '{}');
    expect(isTutorialSeen()).toBe(true);
  });

  it('is false when storage is disabled', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(isTutorialSeen()).toBe(false);
  });
});
