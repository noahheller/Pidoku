import { describe, expect, it, vi } from 'vitest';
import { clearAllLocalData } from './clearAllLocalData';
import { stubLocalStorage } from './testStorage';

describe('clearAllLocalData', () => {
  it("removes every Pidoku key and leaves other sites' keys alone", () => {
    const store = stubLocalStorage();
    for (const key of ['pidoku:streak', 'pidoku:progress:abc', 'pidoku:has-account', 'firebase:authUser', 'other']) store.set(key, '1');
    clearAllLocalData();
    expect([...store.keys()]).toEqual(['firebase:authUser', 'other']);
  });

  it('does nothing when storage is disabled', () => {
    vi.stubGlobal('localStorage', {
      get length(): number {
        throw new Error('disabled');
      },
    });
    expect(() => clearAllLocalData()).not.toThrow();
  });
});
