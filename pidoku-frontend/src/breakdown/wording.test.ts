import { describe, expect, it } from 'vitest';
import { aTechnique, techniqueLabel } from './wording';

describe('techniqueLabel', () => {
  it('adds a count only past one', () => {
    expect(techniqueLabel('X_WING', 1)).toBe('X-Wing');
    expect(techniqueLabel('X_WING', 3)).toBe('X-Wing ×3');
  });
});

describe('aTechnique', () => {
  it('names a technique with its article', () => {
    expect(aTechnique('NAKED_PAIR')).toBe('a naked pair');
    expect(aTechnique('X_WING')).toBe('an X-Wing');
    expect(aTechnique('INTERSECTION_REMOVAL')).toBe('an intersection removal');
  });
});
