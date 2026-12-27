import { describe, expect, it } from 'vitest';
import type { DigitMove } from '../api';
import { digitSolve, normal, randoms, SIMULATION } from '../testSolves';
import { boardOrder, digitSpeeds, solveCurve } from './digitStats';

const DIGITS = [3, 1, 4, 1, 5, 9, 2, 6, 5];

/** 45 digits, `step(i, digit)` ms apart, down the board from the top. */
function moves(step: (i: number, digit: number) => number): DigitMove[] {
  let t = 0;
  return Array.from({ length: 45 }, (_, i) => {
    const digit = DIGITS[(i * 4) % 9];
    const pace = step(i, digit);
    t += pace;
    return [t, i, digit, i === 0 ? null : pace];
  });
}

describe('solveCurve', () => {
  it('shows a steady solve as a straight line', () => {
    const curve = solveCurve(Array.from({ length: 6 }, () => digitSolve(moves(() => 1000))))!;
    expect(curve.solves).toBe(6);
    expect(curve.points[0].filled).toBe(0);
    expect(curve.points[10].filled).toBeCloseTo(0.5, 1);
    expect(curve.points[20]).toMatchObject({ time: 1, filled: 1, low: 1, high: 1 });
  });

  it('finds where they slow down', () => {
    const curve = solveCurve(Array.from({ length: 6 }, () => digitSolve(moves((i) => (i >= 18 && i < 22 ? 20_000 : 1000)))))!;
    expect(curve.slowest.from).toBeCloseTo(0.4);
    expect(curve.slowest.share).toBeGreaterThan(0.4);
  });

  it('only goes by whole solves, and enough of them', () => {
    expect(solveCurve([])).toBeNull();
    const four = Array.from({ length: 4 }, () => digitSolve(moves(() => 1000)));
    expect(solveCurve([...four, digitSolve(moves(() => 1000), { complete: false })])).toBeNull();
  });
});

describe('boardOrder', () => {
  it('goes from the first cells filled to the last', () => {
    const order = boardOrder(Array.from({ length: 10 }, () => digitSolve(moves(() => 1000))))!;
    expect(order.cells[0]).toBe(0);
    expect(order.cells[44]).toBe(1);
    expect(order.habit).toBe(true);
    // Always given: nothing to say.
    expect(order.cells[45]).toBeNull();
    expect(boardOrder([digitSolve(moves(() => 1000))])).toBeNull();
  });
});

describe('habits', () => {
  /** Boards with about 50 of the 81 cells to fill, from the top down more or less strictly. */
  const player = (n: number, pull: number, seed: number) => {
    const random = randoms(seed);
    return Array.from({ length: n }, () => {
      const cells = Array.from({ length: 81 }, (_, cell) => ({ cell, at: (pull * cell) / 81 + random() }))
        .filter(() => random() < 0.6)
        .sort((a, b) => a.at - b.at);
      return digitSolve(cells.map(({ cell }, i): DigitMove => [(i + 1) * 1000, cell, 3, null]));
    });
  };

  it('are found when they are there', () => {
    expect(boardOrder(player(26, 0.5, 5))!.habit).toBe(true);
  });

  it('are hardly ever seen in a random order', SIMULATION, () => {
    let wrong = 0;
    for (let seed = 1; seed <= 40; seed++) if (boardOrder(player(15, 0, seed * 7717))!.habit) wrong++;
    expect(wrong).toBeLessThanOrEqual(2);
  });
});

describe('digitSpeeds', () => {
  /** Digits in a new order each solve, going faster as the board fills up. */
  const player = (n: number, doubled: number, seed = 3) => {
    const random = randoms(seed);
    return Array.from({ length: n }, () => {
      const order = Array.from({ length: 45 }, (_, i) => ({ digit: DIGITS[i % 9], at: random() })).sort((x, y) => x.at - y.at);
      let t = 0;
      return digitSolve(
        order.map(({ digit }, i): DigitMove => {
          const pace = Math.round(12_000 * 0.96 ** i * (digit === 1 || digit === 5 ? doubled : 1) * Math.exp(0.6 * normal(random)));
          t += pace;
          return [t, i, digit, i === 0 ? null : pace];
        }),
      );
    });
  };

  it('finds that the doubled digits take longer, when they do', () => {
    const speeds = digitSpeeds(player(20, 1.8))!;
    expect(speeds.digits.map((d) => d.digit)).toEqual([1, 2, 3, 4, 5, 6, 9]);
    expect(speeds.doubled!.verdict).toBe('slower');
    expect(speeds.digits.find((d) => d.digit === 1)!.clear).toBe(true);
    expect(speeds.doubled!.low).toBeLessThan(speeds.doubled!.ratio);
    expect(speeds.doubled!.high).toBeGreaterThan(speeds.doubled!.ratio);
  });

  it("rarely finds a difference that isn't there", SIMULATION, () => {
    let wrong = 0;
    let digits = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const speeds = digitSpeeds(player(12, 1, seed * 977))!;
      if (speeds.doubled!.verdict !== 'unsure') wrong++;
      if (speeds.digits.some((d) => d.clear)) digits++;
    }
    expect(wrong).toBeLessThanOrEqual(4);
    expect(digits).toBeLessThanOrEqual(5);
  });

  it('says the same thing every time', () => {
    expect(digitSpeeds(player(8, 1.2))).toEqual(digitSpeeds(player(8, 1.2)));
  });

  it("leaves out solves whose notes passes aren't known, and says nothing of too few", () => {
    expect(digitSpeeds(player(20, 1).map((s) => ({ ...s, notesKnown: false })))).toBeNull();
    expect(digitSpeeds(player(4, 1))).toBeNull();
    expect(digitSpeeds([])).toBeNull();
  });
});
