import { describe, expect, it } from 'vitest';
import penaltiesSource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/attempt/Penalties.java?raw';
import { HINT_STEP_PENALTY_MS, mistakePenaltyMs, penaltyMs, rankedMs } from './penalties';

describe('the penalties mirror the API', () => {
  /** A Java number, e.g. "12_000". */
  const number = (java: string) => Number(java.replaceAll('_', ''));

  it('charges the same for a mistake, squared as they add up', () => {
    expect(mistakePenaltyMs(1)).toBe(number(/MISTAKE_UNIT_MS = ([\d_]+);/.exec(penaltiesSource)![1]));
    expect(penaltiesSource).toContain('return MISTAKE_UNIT_MS * count * count;');
  });

  it('charges the same for each hint step', () => {
    expect(HINT_STEP_PENALTY_MS).toEqual(/HINT_STEP_MS = \{([^}]*)\}/.exec(penaltiesSource)![1].split(',').map(number));
  });
});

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
