import { describe, expect, it } from 'vitest';
import { average, DEFAULT_TUNING, median, outliers, parseTuning, quantile, runningAverage, snapToPi, tuned } from './tuning';

describe('average', () => {
  it('knows its means', () => {
    expect(average([1, 2, 4], 'mean')).toBeCloseTo(7 / 3);
    expect(average([1, 2, 4], 'median')).toBe(2);
    expect(average([1, 2, 4], 'geometric')).toBeCloseTo(2);
    expect(average([1, 2, 4], 'harmonic')).toBeCloseTo(12 / 7);
    expect(average([], 'mean')).toBeNull();
  });

  it('agrees with itself on equal times', () => {
    for (const kind of ['mean', 'median', 'geometric', 'harmonic'] as const) expect(average([5000, 5000, 5000], kind)).toBeCloseTo(5000);
  });
});

describe('quantile', () => {
  it('lies between values when it has to', () => {
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(quantile([10, 20, 30, 40], 0.25)).toBe(17.5);
    expect(quantile([7], 0.9)).toBe(7);
    expect(median([3, 1, 2])).toBe(2);
  });
});

describe('outliers', () => {
  const times = [100, 105, 110, 115, 120, 125, 900].map((s) => s * 1000);
  const rule = (over: Partial<typeof DEFAULT_TUNING>) => outliers(times, { ...DEFAULT_TUNING, ...over });

  it('finds the odd one out by either rule', () => {
    expect(rule({ outliers: 'tukey', k: 1.5 })).toEqual([false, false, false, false, false, false, true]);
    expect(rule({ outliers: 'mad', k: 3 })).toEqual([false, false, false, false, false, false, true]);
  });

  it('lets more in with a larger k', () => {
    const fence = (k: number) => outliers([100, 110, 120, 130, 140, 250], { ...DEFAULT_TUNING, outliers: 'tukey', k }).filter(Boolean).length;
    expect(fence(1)).toBe(1);
    expect(fence(5)).toBe(0);
  });

  it('trims both ends by the share asked for', () => {
    expect(rule({ outliers: 'trim', trim: 15 })).toEqual([true, false, false, false, false, false, true]);
    expect(rule({ outliers: 'trim', trim: 10 })).toEqual(times.map(() => false));
  });

  it('calls nothing an outlier when it is off, with few solves, or when they are all the same', () => {
    expect(rule({ outliers: 'off' })).not.toContain(true);
    expect(outliers([1, 1, 1, 900], { ...DEFAULT_TUNING, outliers: 'tukey' })).not.toContain(true);
    for (const outlierRule of ['tukey', 'mad'] as const) expect(outliers([5, 5, 5, 5, 5, 5], { ...DEFAULT_TUNING, outliers: outlierRule })).not.toContain(true);
  });
});

describe('runningAverage', () => {
  it('starts at the third solve and forgets the ones before its window', () => {
    expect(runningAverage([1, 2, 3, 4, 50], 3, 'median')).toEqual([null, null, 2, 3, 4]);
  });
});

describe('tuned', () => {
  it('keeps outliers out of the averages but in their place', () => {
    const t = tuned([100, 105, 900, 110, 115, 120, 125], { ...DEFAULT_TUNING, outliers: 'tukey', window: 3 });
    expect(t.points.map((p) => p.outlier)).toEqual([false, false, true, false, false, false, false]);
    expect(t.points.map((p) => p.average)).toEqual([null, null, null, 105, 110, 115, 120]);
    expect(t.kept).not.toContain(900);
    expect(t.usual).toBe(112.5);
    expect(tuned([], DEFAULT_TUNING)).toEqual({ points: [], kept: [], usual: null });
  });
});

describe('settings', () => {
  it('has a notch at π', () => {
    expect(snapToPi(3.1)).toBe(Math.PI);
    expect(snapToPi(3)).toBe(3);
    expect(snapToPi(3.2)).toBe(3.2);
  });

  it('keeps what is valid and drops the rest', () => {
    expect(parseTuning(null)).toEqual(DEFAULT_TUNING);
    expect(parseTuning({ outliers: 'tukey', k: Math.PI, average: 'geometric', log: true, window: 7 })).toEqual({
      ...DEFAULT_TUNING,
      outliers: 'tukey',
      k: Math.PI,
      average: 'geometric',
      log: true,
      window: 7,
    });
    expect(parseTuning({ outliers: 'magic', k: 99, trim: -1, average: 3, log: 'yes', window: 0 })).toEqual(DEFAULT_TUNING);
  });
});
