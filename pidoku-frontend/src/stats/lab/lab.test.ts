import { describe, expect, it } from 'vitest';
import type { StatsSolve } from '../api';
import { normal, randoms, SIMULATION, solve } from '../testSolves';
import { chanceUnder, fitLearning, formatChance, gcd, learningSolves, outlook, perDoubling, piFromTimes, tCdf, timeAtChance, tQuantile } from './lab';

describe("Student's t", () => {
  it('matches the tables', () => {
    expect(tQuantile(0.975, 6)).toBeCloseTo(2.4469, 3);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.2281, 3);
    expect(tQuantile(0.95, 30)).toBeCloseTo(1.6973, 3);
    expect(tQuantile(0.025, 10)).toBeCloseTo(-2.2281, 3);
    expect(tCdf(0, 7)).toBeCloseTo(0.5);
    // One degree of freedom is the Cauchy distribution.
    expect(tCdf(1, 1)).toBeCloseTo(0.75, 5);
  });
});

/** Solves that follow a power law: easy ones from 5 minutes, hard from 15, `noise` on the logarithm. */
function practiced(n: number, slope: number, noise: number, seed = 7): StatsSolve[] {
  const random = randoms(seed);
  return Array.from({ length: n }, (_, i) => {
    const difficulty = i % 3 === 0 ? 'hard' : 'easy';
    return solve({ difficulty, gameMs: Math.round((difficulty === 'hard' ? 900_000 : 300_000) * (i + 1) ** slope * Math.exp(noise * normal(random))) });
  });
}

describe('the learning curve', () => {
  it('finds the power that was put in', () => {
    const fit = fitLearning(practiced(60, -0.2, 0.0001))!;
    expect(fit.slope).toBeCloseTo(-0.2, 2);
    expect(fit.verdict).toBe('faster');
    expect(perDoubling(fit.slope)).toBeCloseTo(0.13, 2);
    // Every solve is on the curve, which starts at 1 whatever the difficulty.
    for (const p of fit.points) expect(p.share).toBeCloseTo(p.k ** fit.slope, 2);
  });

  it('has the truth in its range about 95% of the time', () => {
    let within = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const fit = fitLearning(practiced(25, -0.15, 0.35, seed * 7919))!;
      if (fit.low <= -0.15 && fit.high >= -0.15) within++;
    }
    expect(within / 400).toBeGreaterThan(0.92);
    expect(within / 400).toBeLessThan(0.98);
  });

  it("can't tell for a player who isn't changing", () => {
    expect(fitLearning(practiced(30, 0, 0.3))!.verdict).toBe('unsure');
    expect(fitLearning(Array.from({ length: 12 }, () => solve()))!.verdict).toBe('unsure');
  });

  it('needs enough solves, spread over few enough difficulties', () => {
    expect(fitLearning([])).toBeNull();
    expect(fitLearning(practiced(9, -0.2, 0.1))).toBeNull();
    const each = (['trivial', 'easy', 'medium', 'hard', 'expert', 'fiendish'] as const).flatMap((difficulty) => [solve({ difficulty }), solve({ difficulty })]);
    expect(fitLearning(each)).toBeNull();
  });

  it('goes by first solves without help or a race', () => {
    const own = solve();
    expect(learningSolves([own, solve({ counts: false }), solve({ race: true }), solve({ hintsUsed: 1 }), solve({ autoNotes: true })])).toEqual([own]);
  });
});

describe('the odds machine', () => {
  it('is right about as often as it says, for a player who keeps improving', SIMULATION, () => {
    const under: Record<string, number> = { '0.25': 0, '0.5': 0, '0.9': 0 };
    const runs = 400;
    for (let seed = 1; seed <= runs; seed++) {
      const all = practiced(31, -0.2, 0.35, seed * 6101);
      const next = all[30];
      const o = outlook(fitLearning(all.slice(0, 30))!, next.difficulty)!;
      for (const p of Object.keys(under)) if (next.gameMs <= timeAtChance(o, Number(p))) under[p]++;
    }
    for (const [p, n] of Object.entries(under)) expect(Math.abs(n / runs - Number(p))).toBeLessThan(0.07);
  });

  it('goes up with the time allowed, and undoes itself', () => {
    const o = outlook(fitLearning(practiced(30, -0.1, 0.3))!, 'easy')!;
    expect(chanceUnder(o, 60_000)).toBeLessThan(chanceUnder(o, 200_000));
    expect(chanceUnder(o, timeAtChance(o, 0.3))).toBeCloseTo(0.3, 3);
  });

  it('says nothing of a difficulty barely played', () => {
    expect(outlook(fitLearning(practiced(30, 0, 0.2))!, 'fiendish')).toBeNull();
  });

  it('never promises', () => {
    expect([0, 0.004, 0.123, 0.998].map(formatChance)).toEqual(['under 1%', 'under 1%', '12%', 'over 99%']);
  });
});

describe('π from times', () => {
  it('closes in on π with random times', () => {
    const random = randoms(11);
    const e = piFromTimes(Array.from({ length: 600 }, () => 60_000 + Math.floor(random() * 1_500_000)))!;
    expect(Math.abs(e.pi - Math.PI)).toBeLessThan(0.05);
    expect(e.pairs).toBe((600 * 599) / 2);
    expect(e.history[e.history.length - 1]).toEqual({ n: 600, pi: e.pi });
    expect(e.rounded).toBe(false);
  });

  it("is off by about its wobble", () => {
    let within = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const random = randoms(seed * 4001);
      const e = piFromTimes(Array.from({ length: 40 }, () => 60_000 + Math.floor(random() * 1_500_000)))!;
      if (Math.abs(e.pi - Math.PI) <= 2 * e.wobble) within++;
    }
    expect(within / 200).toBeGreaterThan(0.85);
  });

  it('notices a clock that rounds', () => {
    const random = randoms(5);
    const times = Array.from({ length: 40 }, (_, i) => Math.floor(random() * 1_500_000) * (i % 3 === 0 ? 100 : 1) + 100);
    expect(piFromTimes(times)!.rounded).toBe(true);
  });

  it('needs ten times, and at least one pair with nothing in common', () => {
    expect(piFromTimes([1, 2, 3])).toBeNull();
    expect(piFromTimes(new Array(12).fill(1000))).toBeNull();
    expect(gcd(12, 18)).toBe(6);
  });
});
