import { formatTime } from '../game/format';
import type { StatsSolve } from './api';
import type { TimePoint } from './charts/TimesChart';
import { histogram, timeOf, type Bin, type TimeKind } from './solveStats';
import { inFrame, shownBy, type TimeFrame, type Zoom } from './timeFrame';
import { average, tuned, type AverageKind, type Tuning } from './tuning';

/** What the times card shows of a difficulty's solves, and says of them, for how the player has set it. */
export interface TimesView {
  /** Solves there are to show, whenever they were: 0 when each was a party race and those are left out. */
  eligible: number;
  /** Those in the time frame, oldest first. */
  points: TimePoint[];
  /** What the average is called: "mean", "geometric mean"... */
  averageName: string;
  /** The average over the solves shown, in a sentence. */
  summary: string;
  /** How the times shown spread, and where on the bars their average is (0 to 1). Null when every one is left out as an outlier. */
  spread: { bins: Bin[]; averageMs: number; averageAt: number } | null;
}

const AVERAGE_WORDS: Record<AverageKind, string> = { mean: 'mean', median: 'median', geometric: 'geometric mean', harmonic: 'harmonic mean' };

/** "in the last 30 days", "in the last year". */
export function frameText(frame: TimeFrame): string {
  return `in the last ${frame === '365' ? 'year' : `${frame} days`}`;
}

export function timesView(solves: readonly StatsSolve[], { kind, tuning, frame, zoom, now }: { kind: TimeKind; tuning: Tuning; frame: TimeFrame; zoom: Zoom | null; now: Date }): TimesView {
  const eligible = solves.filter((s) => !(tuning.noRaces && s.race));
  const times = eligible.map((s) => timeOf(s, kind));
  // Over every solve, so that outliers and the running average don't change with what's shown.
  const { points: at } = tuned(times, tuning);
  const points: TimePoint[] = eligible.map((solve, i) => ({ solve, ms: times[i], ...at[i] })).filter((p) => inFrame(Date.parse(p.solve.completedAt), frame, now));

  const [first, last] = shownBy(zoom, points.map((p) => Date.parse(p.solve.completedAt)));
  const shown = points.slice(first, last + 1);
  const kept = shown.filter((p) => !p.outlier).map((p) => p.ms);
  const averageMs = average(kept, tuning.average);
  const averageName = AVERAGE_WORDS[tuning.average];
  const during = shown.length < points.length ? ' in this stretch' : frame === 'all' ? '' : ` ${frameText(frame)}`;
  if (averageMs === null) {
    return { eligible: eligible.length, points, averageName, summary: `Every solve${during} is left out as an outlier.`, spread: null };
  }

  const leftOut = shown.length - kept.length;
  const bins = histogram(kept, tuning.log);
  return {
    eligible: eligible.length,
    points,
    averageName,
    summary: `Your ${averageName} is ${formatTime(averageMs)} over ${kept.length} ${kept.length === 1 ? 'solve' : 'solves'}${during}${leftOut > 0 ? `, with ${leftOut} left out` : ''}.`,
    spread: { bins, averageMs, averageAt: placeOn(bins, averageMs, tuning.log) },
  };
}

/** How far along the bars a time is, from 0 to 1. */
function placeOn(bins: readonly Bin[], ms: number, log: boolean): number {
  const scale = log ? Math.log : (x: number) => x;
  const from = scale(Math.max(1, bins[0].from));
  const to = scale(bins[bins.length - 1].to);
  return (scale(ms) - from) / (to - from);
}
