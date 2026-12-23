import { describe, expect, it } from 'vitest';
import {
  calendar,
  calendarLevel,
  countedFrom,
  curiosities,
  formatDuration,
  histogram,
  isPrime,
  logTicks,
  mostPlayed,
  odometer,
  playTime,
  summarize,
  timeSplit,
  timeTicks,
  whenPlayed,
} from './solveStats';
import { solve } from './testSolves';

const NOW = new Date(2026, 11, 23, 15, 0);
/** A local time, as the server would send it. */
const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).toISOString();

describe('summarize', () => {
  // The same cases as the API's StatsControllerTest: the two must agree.
  it('sums up each difficulty, easiest first, with penalties', () => {
    const solves = [
      solve({ difficulty: 'hard', gameMs: 600_000 }),
      solve({ gameMs: 100_000 }),
      solve({ gameMs: 300_000, mistakes: 2, mistakePenaltyMs: 48_000 }),
      solve({ gameMs: 200_000 }),
    ].map((s) => ({ ...s, completedAt: at(12, 20) }));
    const stats = summarize(solves, 'all', false, NOW);
    expect(stats.map((d) => d.difficulty)).toEqual(['easy', 'hard']);
    expect(stats[0]).toEqual({
      difficulty: 'easy',
      solved: 3,
      assisted: 0,
      averageMs: 216_000,
      medianMs: 200_000,
      bestMs: 100_000,
      cleanSolves: 2,
      averageMistakes: 2 / 3,
      recentSolved: 3,
      recentAverageMs: 216_000,
    });
  });

  it('goes by the raw time when asked, penalties left out', () => {
    const solves = [solve({ gameMs: 100_000, completedAt: at(12, 20) }), solve({ gameMs: 200_000, mistakes: 1, mistakePenaltyMs: 30_000, hintsUsed: 1, hintPenaltyMs: 90_000, completedAt: at(12, 20) })];
    expect(summarize(solves, 'all', true, NOW, 'raw')[0]).toMatchObject({ averageMs: 150_000, medianMs: 150_000, bestMs: 100_000, recentAverageMs: 150_000 });
    expect(summarize(solves, 'all', true, NOW, 'total')[0]).toMatchObject({ averageMs: 210_000, medianMs: 210_000, recentAverageMs: 210_000 });
  });

  it('leaves assisted solves out unless asked, and says how many', () => {
    const solves = [solve({ gameMs: 300_000 }), solve({ gameMs: 100_000, hintsUsed: 2, hintPenaltyMs: 20_000 }), solve({ gameMs: 150_000, autoNotes: true })];
    expect(summarize(solves, 'all', false, NOW)[0]).toMatchObject({ solved: 1, assisted: 2, bestMs: 300_000 });
    // A hint makes a solve not clean; auto notes don't.
    expect(summarize(solves, 'all', true, NOW)[0]).toMatchObject({ solved: 3, bestMs: 120_000, cleanSolves: 2 });
  });

  it('shows a difficulty with only assisted solves, with no times', () => {
    expect(summarize([solve({ hintsUsed: 1 })], 'all', false, NOW)[0]).toMatchObject({ solved: 0, assisted: 1, averageMs: null, medianMs: null, bestMs: null, averageMistakes: 0 });
  });

  it('only counts the last 30 days as recent', () => {
    const solves = [solve({ gameMs: 600_000, completedAt: at(11, 1) }), solve({ gameMs: 300_000, completedAt: at(12, 20) })];
    expect(summarize(solves, 'all', false, NOW)[0]).toMatchObject({ averageMs: 450_000, recentSolved: 1, recentAverageMs: 300_000 });
  });

  it('goes by first solves from the source', () => {
    const daily = solve({ daily: true, random: false });
    const replay = solve({ counts: false });
    // A campaign puzzle, say: neither a daily nor a random one.
    const other = solve({ random: false });
    expect(countedFrom([daily, replay, other, solve()], 'daily')).toEqual([daily]);
    expect(countedFrom([daily, replay, other, solve()], 'random')).toEqual([solve()]);
    expect(countedFrom([daily, replay, other, solve()], 'all')).toHaveLength(3);
  });
});

describe('play time', () => {
  it('adds up every solve, replays too, and unfinished puzzles', () => {
    const solves = [solve({ gameMs: 60_000 }), solve({ gameMs: 120_000, counts: false }), solve({ difficulty: 'hard', gameMs: 600_000 })];
    const time = playTime(solves, 30_000);
    expect(time.totalMs).toBe(810_000);
    expect(time.longest).toBe(solves[2]);
    expect(time.typicalMs).toBe(120_000);
    expect(time.byDifficulty).toEqual([
      { difficulty: 'easy', ms: 180_000, solves: 2 },
      { difficulty: 'hard', ms: 600_000, solves: 1 },
    ]);
    expect(playTime([], 0)).toEqual({ totalMs: 0, longest: null, typicalMs: null, byDifficulty: [] });
  });

  it('is said in hours and minutes', () => {
    expect([0, 5_000, 59 * 60_000, 3_600_000, 24_900_000].map(formatDuration)).toEqual(['0 min', 'under a minute', '59 min', '1 h', '6 h 55 min']);
  });

  it('splits into solving and penalties', () => {
    expect(timeSplit([solve({ gameMs: 10, mistakePenaltyMs: 2, hintPenaltyMs: 3 }), solve({ gameMs: 5 })])).toEqual({ solvingMs: 15, mistakesMs: 2, hintsMs: 3 });
  });
});

describe('the calendar', () => {
  it('runs from a Monday up to today, by local date', () => {
    const weeks = calendar([solve({ completedAt: at(12, 23, 0), gameMs: 1000 }), solve({ completedAt: at(12, 23, 14), gameMs: 2000 }), solve({ completedAt: at(1, 1) })], NOW, 26);
    expect(weeks).toHaveLength(26);
    expect(weeks.slice(0, -1).every((w) => w.length === 7)).toBe(true);
    // December 23, 2026 is a Wednesday.
    expect(weeks[25]).toEqual([
      { date: '2026-12-21', ms: 0, solves: 0 },
      { date: '2026-12-22', ms: 0, solves: 0 },
      { date: '2026-12-23', ms: 3000, solves: 2 },
    ]);
    // No date missed or doubled over the change of the clocks.
    expect(new Set(weeks.flat().map((d) => d.date)).size).toBe(25 * 7 + 3);
  });

  it('shades by minutes played', () => {
    expect([0, 1, 10, 30, 60].map((m) => calendarLevel(m * 60_000))).toEqual([0, 1, 2, 3, 4]);
  });

  it('counts hours and weekdays, Monday first', () => {
    const { hours, weekdays } = whenPlayed([solve({ completedAt: at(12, 21, 9) }), solve({ completedAt: at(12, 20, 23) })]);
    expect([hours[9], hours[23], hours[0]]).toEqual([1, 1, 0]);
    expect(weekdays).toEqual([1, 0, 0, 0, 0, 0, 1]);
  });
});

describe('the odometer', () => {
  it('counts digits toward the next stretch of π', () => {
    const solves = Array.from({ length: 41 }, (_, i) => solve({ digits: 45, completedAt: at(12, 1 + (i % 20)) }));
    const o = odometer(solves, NOW);
    expect(o).toMatchObject({ digits: 1845, places: 1844, milestone: 3141 });
    // 1845 digits in 22 days and 3 hours: 1,296 more in about 15.5.
    expect(o.due?.getDate()).toBe(8);
    expect(o.due?.getMonth()).toBe(0);
  });

  it('gives no date without recent solves, and copes with none at all', () => {
    expect(odometer([solve({ completedAt: at(1, 1) })], NOW).due).toBeNull();
    expect(odometer([], NOW)).toEqual({ digits: 0, places: 0, milestone: 31, due: null });
  });
});

describe('curiosities', () => {
  it('finds the solve nearest 3:14.159, primes and palindromes', () => {
    const near = solve({ gameMs: 195_000 });
    const palindrome = solve({ gameMs: 741_500 }); // 12:21
    const prime = solve({ gameMs: 307_900 }); // 307 s
    const c = curiosities([solve({ gameMs: 300_000 }), palindrome, prime, near])!;
    expect(c.closestToPi).toBe(near);
    expect(c.palindromes).toEqual({ count: 1, latest: palindrome });
    expect(c.primes).toEqual({ count: 1, largest: prime });
    expect(curiosities([])).toBeNull();
  });

  it('knows a prime', () => {
    expect([0, 1, 2, 9, 97, 221, 307].filter(isPrime)).toEqual([2, 97, 307]);
  });
});

describe('axes', () => {
  it('has round ticks that reach past the longest time', () => {
    expect(timeTicks(290_000)).toEqual([0, 60_000, 120_000, 180_000, 240_000, 300_000]);
    expect(timeTicks(1000).length).toBeGreaterThan(1);
    const ticks = logTicks(41_000, 2_100_000);
    expect(ticks[0]).toBeLessThanOrEqual(41_000);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(2_100_000);
    expect(logTicks(60_000, 60_000).length).toBeGreaterThan(1);
  });

  it('puts every time in a bin, on either axis', () => {
    const times = [41_000, 60_000, 299_999, 300_000, 2_100_000];
    for (const log of [false, true]) {
      const bins = histogram(times, log);
      expect(bins.reduce((n, b) => n + b.count, 0)).toBe(times.length);
      expect(bins[0].count).toBeGreaterThan(0);
      expect(bins[bins.length - 1].count).toBeGreaterThan(0);
      for (const b of bins) expect(b.to).toBeGreaterThan(b.from);
    }
    expect(histogram([300_000], false).map((b) => b.count)).toEqual([1]);
    expect(histogram([], false)).toEqual([]);
  });

  it('names the difficulty played most', () => {
    expect(mostPlayed([solve({ difficulty: 'hard' }), solve(), solve({ difficulty: 'hard' })])).toBe('hard');
    expect(mostPlayed([solve({ difficulty: 'hard' }), solve()])).toBe('easy');
    expect(mostPlayed([])).toBeNull();
  });
});
