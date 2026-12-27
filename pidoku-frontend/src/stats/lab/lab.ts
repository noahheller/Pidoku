import type { StatsSolve } from '../../api/client';
import type { Difficulty } from '../../game/difficulty';
import { isAssisted } from '../solveStats';

/**
 * The Lab's math on whole solves: the learning curve, the odds of beating a time, and π from the
 * player's own times. Each says nothing until there's enough to go on, as docs/ROADMAP.md's "Rules
 * for comparing with the solver" ask of anything the game tells a player about themselves.
 */

/** Student's t distribution's share below `t`. */
export function tCdf(t: number, df: number): number {
  // With x = √df·tan θ the density is a power of cos θ, smooth over a finite range: Simpson's rule does it.
  const area = (to: number) => {
    const n = 200;
    const h = to / n;
    let sum = 0;
    for (let i = 0; i <= n; i++) sum += (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * Math.cos(i * h) ** (df - 1);
    return (sum * h) / 3;
  };
  const half = area(Math.atan(Math.abs(t) / Math.sqrt(df))) / area(Math.PI / 2) / 2;
  return t < 0 ? 0.5 - half : 0.5 + half;
}

/** The `t` with a share `p` of the distribution below it. */
export function tQuantile(p: number, df: number): number {
  let low = -1000;
  let high = 1000;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (tCdf(mid, df) < p) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Solves the learning curve goes by: first solves on the player's own, not in a race. */
export function learningSolves(solves: readonly StatsSolve[]): StatsSolve[] {
  return solves.filter((s) => s.counts && !s.race && !isAssisted(s));
}

export const MIN_FOR_LEARNING = 10;
const MIN_DF = 6;

/**
 * The power law of practice, fitted to every difficulty at once: a time is the difficulty's own
 * level times the solve's number to a shared power. On logarithms that's a straight line per
 * difficulty, all with the same slope (least squares).
 */
export interface Learning {
  /** Solves it goes by. */
  n: number;
  /** The power: below 0 is getting faster. With its 95% range. */
  slope: number;
  low: number;
  high: number;
  /** Clearly one way or the other, or not (the range includes 0). */
  verdict: 'faster' | 'slower' | 'unsure';
  /** How far a solve lands from the curve, on the logarithm of its time. */
  spread: number;
  df: number;
  sxx: number;
  /** Each difficulty's mean of ln(solve number) and ln(time), and its solves. */
  groups: Map<Difficulty, { x: number; y: number; n: number }>;
  /** Each solve's number and its time as a share of where the player started at that difficulty (1 is the start of the curve). */
  points: { k: number; share: number; solve: StatsSolve }[];
}

/** @param solves oldest first, from `learningSolves`. Null when there are too few to fit. */
export function fitLearning(solves: readonly StatsSolve[]): Learning | null {
  if (solves.length < MIN_FOR_LEARNING) return null;
  const rows = solves.map((solve, i) => ({ solve, k: i + 1, x: Math.log(i + 1), y: Math.log(Math.max(1, solve.gameMs)) }));
  const groups: Learning['groups'] = new Map();
  for (const { solve, x, y } of rows) {
    const g = groups.get(solve.difficulty) ?? { x: 0, y: 0, n: 0 };
    groups.set(solve.difficulty, { x: g.x + x, y: g.y + y, n: g.n + 1 });
  }
  for (const [d, g] of groups) groups.set(d, { x: g.x / g.n, y: g.y / g.n, n: g.n });

  const off = rows.map((r) => {
    const g = groups.get(r.solve.difficulty)!;
    return { dx: r.x - g.x, dy: r.y - g.y };
  });
  const df = rows.length - groups.size - 1;
  const sxx = off.reduce((s, { dx }) => s + dx * dx, 0);
  if (df < MIN_DF || sxx === 0) return null;
  const slope = off.reduce((s, { dx, dy }) => s + dx * dy, 0) / sxx;
  const spread = Math.sqrt(off.reduce((s, { dx, dy }) => s + (dy - slope * dx) ** 2, 0) / df);
  const reach = tQuantile(0.975, df) * (spread / Math.sqrt(sxx));
  const low = slope - reach;
  const high = slope + reach;
  return {
    n: rows.length,
    slope,
    low,
    high,
    verdict: high < 0 ? 'faster' : low > 0 ? 'slower' : 'unsure',
    spread,
    df,
    sxx,
    groups,
    points: rows.map((r) => {
      const g = groups.get(r.solve.difficulty)!;
      return { k: r.k, share: Math.exp(r.y - (g.y - slope * g.x)), solve: r.solve };
    }),
  };
}

/** How much less time (0.15 is 15% faster; below 0 is slower) each doubling of solves brings, at this power. */
export function perDoubling(slope: number): number {
  return 1 - 2 ** slope;
}

/** Solves needed at a difficulty before its odds are given. */
export const MIN_FOR_ODDS = 3;

/** The spread of times the next solve at a difficulty may take: a t distribution on the logarithm of the time. */
export interface Outlook {
  center: number;
  scale: number;
  df: number;
}

/**
 * Going by the learning curve rather than the player's average: they keep getting faster, so an
 * average of past times made the odds far too low when tried on real solves (scripts/odds-check.mjs).
 */
export function outlook(fit: Learning, difficulty: Difficulty): Outlook | null {
  const g = fit.groups.get(difficulty);
  if (!g || g.n < MIN_FOR_ODDS) return null;
  const x = Math.log(fit.n + 1) - g.x;
  return { center: g.y + fit.slope * x, scale: fit.spread * Math.sqrt(1 + 1 / g.n + (x * x) / fit.sxx), df: fit.df };
}

/** The chance the next solve takes no longer than `ms`. */
export function chanceUnder(o: Outlook, ms: number): number {
  const off = Math.log(Math.max(1, ms)) - o.center;
  if (o.scale === 0) return off < 0 ? 0 : 1;
  return tCdf(off / o.scale, o.df);
}

/** The time the next solve beats with probability `p`. */
export function timeAtChance(o: Outlook, p: number): number {
  return Math.exp(o.center + tQuantile(p, o.df) * o.scale);
}

/** "about 1 in 5"-style honesty: whole percentages, and never 0 or 100. */
export function formatChance(p: number): string {
  return p < 0.01 ? 'under 1%' : p > 0.99 ? 'over 99%' : `${Math.round(p * 100)}%`;
}

export function gcd(a: number, b: number): number {
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

export const MIN_FOR_PI = 10;
/** Pairs grow with the square of the solves: past this many, only the latest are used. */
export const MAX_FOR_PI = 1000;

export interface PiEstimate {
  /** Times it goes by. */
  n: number;
  pairs: number;
  coprime: number;
  pi: number;
  /** About how far off it tends to be (a jackknife: how much it moves when a solve is left out). */
  wobble: number;
  /** The estimate after each solve, from the first with an answer. */
  history: { n: number; pi: number }[];
  /** The browser rounds its clock: far too many times end in 0, sharing a factor they shouldn't, which pushes the estimate up. */
  rounded: boolean;
}

/**
 * π from the player's own times. Two whole numbers picked at random share no factor with
 * probability 6/π², and to the millisecond a solve time is random enough. So of all the pairs of
 * times, the share with no common factor gives √(6 / share).
 */
export function piFromTimes(times: readonly number[]): PiEstimate | null {
  const ms = times.map(Math.round).filter((t) => t > 0).slice(-MAX_FOR_PI);
  const n = ms.length;
  if (n < MIN_FOR_PI) return null;
  const estimate = (pairs: number, coprime: number) => Math.sqrt((6 * pairs) / coprime);
  const withEach = new Array<number>(n).fill(0);
  const history: PiEstimate['history'] = [];
  let coprime = 0;
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (gcd(ms[i], ms[j]) !== 1) continue;
      coprime++;
      withEach[i]++;
      withEach[j]++;
    }
    if (coprime > 0) history.push({ n: i + 1, pi: estimate((i * (i + 1)) / 2, coprime) });
  }
  if (coprime === 0) return null;
  const pairs = (n * (n - 1)) / 2;
  const without = withEach.map((c) => (coprime > c ? estimate(pairs - (n - 1), coprime - c) : null)).filter((e) => e !== null);
  const mean = without.reduce((a, b) => a + b, 0) / without.length;
  const wobble = Math.sqrt(((n - 1) / n) * without.reduce((s, e) => s + (e - mean) ** 2, 0));
  const tens = ms.filter((t) => t % 10 === 0).length;
  // A tenth should: this is three standard deviations past it.
  const rounded = tens > n * 0.1 + 3 * Math.sqrt(n * 0.09);
  return { n, pairs, coprime, pi: estimate(pairs, coprime), wobble, history, rounded };
}
