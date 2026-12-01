import { describe, expect, it } from 'vitest';
import { mistakePenaltyMs, penaltyMs, rankedMs } from './penalties';

describe('mistakePenaltyMs', () => {
  it('is 12 s times the mistakes squared, so each one costs more', () => {
    expect([0, 1, 2, 3, 4].map(mistakePenaltyMs)).toEqual([0, 12_000, 48_000, 108_000, 192_000]);
  });
});

describe('penaltyMs', () => {
  it('adds the hints', () => {
    expect(penaltyMs(2, 30_000)).toBe(78_000);
  });
});

describe('rankedMs', () => {
  it('adds the penalties to the time', () => {
    expect(rankedMs({ elapsedMs: 60_000, penaltyMs: 20_000 })).toBe(80_000);
  });
});
