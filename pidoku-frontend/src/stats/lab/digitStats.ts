import type { DigitSolve } from '../../api/client';
import { rulesFor } from '../../game/rules';
import { median, quantile } from '../tuning';

/** The Lab's math on a supporter's kept solves, digit by digit. It describes how they solve, and gives no advice. */

export const MIN_FOR_CURVE = 5;
/** Points along the curve: every 5% of the solve's time. */
const CURVE_STEPS = 20;

export interface SolveCurve {
  solves: number;
  /** At each share of the solve's time, how much of the board was filled: the median solve, and the middle half of them. */
  points: { time: number; filled: number; low: number; high: number }[];
  /** The tenth of the digits that takes the largest share of the time, e.g. 0.3 for the digits from 30% to 40%. */
  slowest: { from: number; share: number };
}

export function solveCurve(solves: readonly DigitSolve[]): SolveCurve | null {
  const whole = solves.filter((s) => s.complete && s.moves.length >= 10 && s.moves[s.moves.length - 1][0] > 0);
  if (whole.length < MIN_FOR_CURVE) return null;
  const points = Array.from({ length: CURVE_STEPS + 1 }, (_, i) => {
    const time = i / CURVE_STEPS;
    const filled = whole
      .map(({ moves }) => moves.filter(([t]) => t <= time * moves[moves.length - 1][0]).length / moves.length)
      .sort((a, b) => a - b);
    return { time, filled: quantile(filled, 0.5), low: quantile(filled, 0.25), high: quantile(filled, 0.75) };
  });
  const tenths = Array.from({ length: 10 }, (_, i) =>
    median(
      whole.map(({ moves }) => {
        const at = (share: number) => (share === 0 ? 0 : moves[Math.ceil(share * moves.length) - 1][0]);
        return (at((i + 1) / 10) - at(i / 10)) / moves[moves.length - 1][0];
      }),
    ),
  );
  const slowest = tenths.indexOf(Math.max(...tenths));
  return { solves: whole.length, points, slowest: { from: slowest / 10, share: tenths[slowest] } };
}

export const MIN_FOR_HEATMAP = 10;
/** A cell needs this many solves in which it was the player's to fill. */
export const MIN_PER_CELL = 3;
const SHUFFLES = 1000;
/** How rarely chance may make a pattern as strong, over the four ways it's looked for together. */
const CHANCE = 0.01;

export interface BoardOrder {
  size: number;
  solves: number;
  /**
   * Row-major: how far through a solve each cell tends to be filled, 0 (first) to 1 (last). Null for
   * too few solves to say.
   */
  cells: (number | null)[];
  /** The player's order depends on where a cell is, more than chance would explain. If not, `cells` is noise. */
  habit: boolean;
}

/** What a habit could go by: the cell itself, its box, its row or its column. */
const PLACES: ((cell: number) => number)[] = [(c) => c, (c) => Math.floor(c / 27) * 3 + Math.floor((c % 9) / 3), (c) => Math.floor(c / 9), (c) => c % 9];

/** Which cells tend to go in early or late. Null with too few solves. */
export function boardOrder(solves: readonly DigitSolve[]): BoardOrder | null {
  const whole = solves.filter((s) => s.complete && s.moves.length > 1 && s.size === 9);
  if (whole.length < MIN_FOR_HEATMAP) return null;
  const orders = whole.map(({ moves }) => moves.map(([, cell]) => cell));

  /** How far apart places are in when they're filled: 0 if they all average the middle. */
  const spread = (of: readonly number[][], place: (cell: number) => number) => {
    const sum = new Float64Array(81);
    const count = new Float64Array(81);
    for (const cells of of) {
      for (let i = 0; i < cells.length; i++) {
        sum[place(cells[i])] += i / (cells.length - 1) - 0.5;
        count[place(cells[i])]++;
      }
    }
    return sum.reduce((total, s, i) => (count[i] === 0 ? total : total + (s * s) / count[i]), 0);
  };
  // Without a habit each solve's cells could have gone in any order: how often is that as uneven?
  const actual = PLACES.map((place) => spread(orders, place));
  const asUneven = PLACES.map(() => 0);
  const random = seeded(271_828);
  for (let n = 0; n < SHUFFLES; n++) {
    const shuffled = orders.map((cells) => shuffle(cells, random));
    PLACES.forEach((place, i) => {
      if (spread(shuffled, place) >= actual[i]) asUneven[i]++;
    });
  }
  const habit = asUneven.some((n) => (n + 1) / (SHUFFLES + 1) < CHANCE / PLACES.length);

  const at: number[][] = Array.from({ length: 81 }, () => []);
  for (const cells of orders) cells.forEach((cell, i) => at[cell].push(i / (cells.length - 1)));
  return { size: 9, solves: whole.length, cells: at.map((a) => (a.length < MIN_PER_CELL ? null : a.reduce((x, y) => x + y, 0) / a.length)), habit };
}

function shuffle(values: readonly number[], random: () => number): number[] {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const MIN_FOR_SPEEDS = 5;
export const MIN_PER_DIGIT = 20;
/** Paces like one another a digit is compared with, at least. */
const MIN_ALIKE = 5;
const RESAMPLES = 1000;
/** Fewer do for a spread than for the ends of a range. */
const SPREAD_RESAMPLES = 300;
/** Standard errors from the usual before a digit is said to differ: with seven digits, about 1 player in 50 is told so by chance. */
const CLEAR = 3;

export interface DigitSpeeds {
  solves: number;
  digits: {
    digit: number;
    count: number;
    /** The usual think before it. */
    paceMs: number;
    /** That against the player's usual at the same difficulty and point of the solve: 1.2 is 20% longer. */
    relative: number;
    /** More than chance would explain. */
    clear: boolean;
  }[];
  /** The doubled digits (1 and 5) against the rest, compared the same way, with a 99% range (a 95% one cried wolf 8% of the time on made-up players); null for too few of either. */
  doubled: { ratio: number; low: number; high: number; verdict: 'slower' | 'faster' | 'unsure' } | null;
}

/**
 * How long each digit takes. A digit written into a nearly full board is quick whichever it is, and
 * some digits come late more often, so each is set against the player's own usual at the same
 * difficulty and the same fifth of the solve.
 */
export function digitSpeeds(solves: readonly DigitSolve[]): DigitSpeeds | null {
  const known = solves.filter((s) => s.notesKnown && s.size === 9);
  const alike = new Map<string, number[]>();
  const rows = known.map((s) =>
    s.moves.flatMap(([, , digit, paceMs], i) => {
      if (paceMs === null) return [];
      const key = `${s.difficulty}/${Math.floor((5 * i) / s.moves.length)}`;
      const paces = alike.get(key) ?? [];
      if (paces.length === 0) alike.set(key, paces);
      paces.push(paceMs);
      return [{ digit, paceMs, key }];
    }),
  );
  const usual = new Map([...alike].filter(([, p]) => p.length >= MIN_ALIKE).map(([key, p]) => [key, median(p)]));
  const judged = rows
    .map((solve) => solve.flatMap(({ digit, paceMs, key }) => ((usual.get(key) ?? 0) > 0 ? [{ digit, paceMs, relative: paceMs / usual.get(key)! }] : [])))
    .filter((solve) => solve.length > 0);
  if (judged.length < MIN_FOR_SPEEDS) return null;

  const { digits, frequency } = rulesFor(9);
  const all = judged.flat();
  const speeds = digits.flatMap((digit) => {
    const of = all.filter((r) => r.digit === digit);
    if (of.length < MIN_PER_DIGIT) return [];
    const relative = median(of.map((r) => r.relative));
    return [{ digit, count: of.length, paceMs: median(of.map((r) => r.paceMs)), relative, clear: Math.abs(Math.log(relative)) > CLEAR * spreadOf(judged, digit) }];
  });
  if (speeds.length === 0) return null;
  return { solves: judged.length, digits: speeds, doubled: compareDoubled(judged, (d) => frequency[d] > 1) };
}

type Judged = { digit: number; relative: number };

/** The standard error of a digit's `relative`, on its logarithm. As below, whole solves are drawn. */
function spreadOf(solves: readonly Judged[][], digit: number): number {
  const random = seeded(161_803 + digit);
  const perSolve = solves.map((solve) => solve.filter((r) => r.digit === digit).map((r) => r.relative));
  const logs: number[] = [];
  for (let i = 0; i < SPREAD_RESAMPLES; i++) {
    const sample = perSolve.flatMap(() => perSolve[Math.floor(random() * perSolve.length)]);
    if (sample.length > 0) logs.push(Math.log(median(sample)));
  }
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  return Math.sqrt(logs.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (logs.length - 1));
}

function compareDoubled(solves: readonly Judged[][], isDoubled: (digit: number) => boolean): DigitSpeeds['doubled'] {
  const ratio = (sample: readonly Judged[][]) => {
    const one: number[] = [];
    const rest: number[] = [];
    for (const solve of sample) for (const r of solve) (isDoubled(r.digit) ? one : rest).push(r.relative);
    return one.length < MIN_PER_DIGIT || rest.length < MIN_PER_DIGIT ? null : median(one) / median(rest);
  };
  const actual = ratio(solves);
  if (actual === null || !Number.isFinite(actual)) return null;
  // Whole solves are drawn, not digits: the digits of one solve aren't independent of each other.
  const random = seeded(314_159);
  const resampled: number[] = [];
  for (let i = 0; i < RESAMPLES; i++) {
    const r = ratio(solves.map(() => solves[Math.floor(random() * solves.length)]));
    if (r !== null && Number.isFinite(r)) resampled.push(r);
  }
  resampled.sort((a, b) => a - b);
  const low = quantile(resampled, 0.005);
  const high = quantile(resampled, 0.995);
  return { ratio: actual, low, high, verdict: low > 1 ? 'slower' : high < 1 ? 'faster' : 'unsure' };
}

/** A repeatable random source (mulberry32), so the page says the same thing each time it's opened. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
