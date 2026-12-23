/**
 * The maths behind the stats page's "Tune" panel, for supporters: which average, which solves are
 * outliers, and how much to smooth. Everyone else gets DEFAULT_TUNING. Kept in this browser only.
 */

export const AVERAGES = ['mean', 'median', 'geometric', 'harmonic'] as const;
export type AverageKind = (typeof AVERAGES)[number];

export const OUTLIER_RULES = ['off', 'tukey', 'mad', 'trim'] as const;
export type OutlierRule = (typeof OUTLIER_RULES)[number];

export interface Tuning {
  outliers: OutlierRule;
  /** How far out is out, for Tukey (interquartile ranges past the quartiles) and MAD (robust standard deviations). */
  k: number;
  /** For trim: the percentage dropped from each end. */
  trim: number;
  average: AverageKind;
  /** A logarithmic time axis. */
  log: boolean;
  /** Solves in the running average. */
  window: number;
  /** Times include the leaderboards' penalties. */
  penalties: boolean;
  /** Leave out party races, whose clock never pauses. */
  noRaces: boolean;
}

export const DEFAULT_TUNING: Tuning = { outliers: 'off', k: 1.5, trim: 10, average: 'median', log: false, window: 10, penalties: true, noRaces: false };

export const K_RANGE = { min: 1, max: 5, step: 0.1 };
export const TRIM_RANGE = { min: 5, max: 25, step: 5 };
export const WINDOW_RANGE = { min: 3, max: 25, step: 1 };

/** The strength slider has a notch at π: anywhere closer to it than half a step is π itself. */
export function snapToPi(k: number): number {
  return Math.abs(k - Math.PI) < K_RANGE.step / 2 ? Math.PI : k;
}

/** Saved settings, with anything missing or out of range back to its default. */
export function parseTuning(saved: unknown): Tuning {
  const s = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Record<keyof Tuning, unknown>>;
  const d = DEFAULT_TUNING;
  const within = (v: unknown, range: { min: number; max: number }, or: number) => (typeof v === 'number' && v >= range.min && v <= range.max ? v : or);
  const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
  return {
    outliers: OUTLIER_RULES.find((r) => r === s.outliers) ?? d.outliers,
    k: snapToPi(within(s.k, K_RANGE, d.k)),
    trim: within(s.trim, TRIM_RANGE, d.trim),
    average: AVERAGES.find((a) => a === s.average) ?? d.average,
    log: flag(s.log, d.log),
    window: Math.round(within(s.window, WINDOW_RANGE, d.window)),
    penalties: flag(s.penalties, d.penalties),
    noRaces: flag(s.noRaces, d.noRaces),
  };
}

/** The value a share `q` of the way through sorted values, between two of them if need be. */
export function quantile(sorted: readonly number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return low + 1 < sorted.length ? sorted[low] + (at - low) * (sorted[low + 1] - sorted[low]) : sorted[low];
}

const ascending = (values: readonly number[]) => [...values].sort((a, b) => a - b);

export function median(values: readonly number[]): number {
  // A typed array sorts numbers several times faster, which the Lab's resampling needs.
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The average of positive values, or null for none. For the same values: harmonic ≤ geometric ≤ mean. */
export function average(values: readonly number[], kind: AverageKind): number | null {
  if (values.length === 0) return null;
  const mean = (f: (v: number) => number) => values.reduce((sum, v) => sum + f(v), 0) / values.length;
  switch (kind) {
    case 'mean':
      return mean((v) => v);
    case 'median':
      return median(values);
    case 'geometric':
      return Math.exp(mean((v) => Math.log(Math.max(1, v))));
    case 'harmonic':
      return 1 / mean((v) => 1 / Math.max(1, v));
  }
}

/** With fewer values than this, nothing is called an outlier: there's no telling what's usual. */
export const MIN_FOR_OUTLIERS = 5;
/** Makes the median absolute deviation match the standard deviation of a normal distribution. */
const MAD_TO_SIGMA = 1.4826;

/**
 * Which of a difficulty's times are outliers. Judged on the logarithm of the time: solve times have
 * a long tail of slow ones, so on the plain times nearly every outlier would be a slow solve.
 */
export function outliers(times: readonly number[], { outliers: rule, k, trim }: Pick<Tuning, 'outliers' | 'k' | 'trim'>): boolean[] {
  const none = times.map(() => false);
  if (rule === 'off' || times.length < MIN_FOR_OUTLIERS) return none;
  const logs = times.map((t) => Math.log(Math.max(1, t)));
  const sorted = ascending(logs);
  if (rule === 'trim') {
    const each = Math.floor((times.length * trim) / 100);
    const order = times.map((_, i) => i).sort((a, b) => logs[a] - logs[b]);
    const cut = new Set([...order.slice(0, each), ...order.slice(order.length - each)]);
    return times.map((_, i) => cut.has(i));
  }
  if (rule === 'tukey') {
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const reach = k * (q3 - q1);
    return reach === 0 ? none : logs.map((x) => x < q1 - reach || x > q3 + reach);
  }
  const mid = quantile(sorted, 0.5);
  const reach = k * MAD_TO_SIGMA * median(logs.map((x) => Math.abs(x - mid)));
  return reach === 0 ? none : logs.map((x) => Math.abs(x - mid) > reach);
}

/** Each value's average with the ones before it, `window` at most. Null until there are 3, so it doesn't start out as the first dot. */
export function runningAverage(values: readonly number[], window: number, kind: AverageKind): (number | null)[] {
  return values.map((_, i) => (i < 2 ? null : average(values.slice(Math.max(0, i + 1 - window), i + 1), kind)));
}

export interface Tuned {
  /** For each time: whether it was left out, and the running average there (null when left out, or too early for one). */
  points: { outlier: boolean; average: number | null }[];
  /** The times kept, and their average (null for none). */
  kept: number[];
  usual: number | null;
}

/** One difficulty's times, oldest first, as tuned. */
export function tuned(times: readonly number[], tuning: Tuning): Tuned {
  const out = outliers(times, tuning);
  const kept = times.filter((_, i) => !out[i]);
  const running = runningAverage(kept, tuning.window, tuning.average).values();
  return { points: out.map((outlier) => ({ outlier, average: outlier ? null : (running.next().value ?? null) })), kept, usual: average(kept, tuning.average) };
}
