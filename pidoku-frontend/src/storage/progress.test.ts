import { beforeEach, describe, expect, it } from 'vitest';
import { loadHint, saveHint } from './progress';
import { stubLocalStorage } from './testStorage';

beforeEach(() => void stubLocalStorage());

describe('the hint on screen', () => {
  it('is kept per puzzle until it is forgotten', () => {
    const hint = { values: [3, 0], hint: { step: 1 as const, units: [{ type: 'row' as const, index: 0 }], hintsUsed: 1, hintPenaltyMs: 10_000 } };
    saveHint('api-7', hint);
    expect(loadHint('api-7')).toEqual(hint);
    expect(loadHint('api-8')).toBeNull();
    saveHint('api-7', null);
    expect(loadHint('api-7')).toBeNull();
  });
});
