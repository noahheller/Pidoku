import { read, write } from '../storage/local';
import { TIME_KINDS, type StatsSource, type TimeKind } from './solveStats';
import { TIME_FRAMES, type TimeFrame } from './timeFrame';
import { parseTuning, type Tuning } from './tuning';

const STATS_SOURCE_KEY = 'pidoku:stats-source';
const STATS_ASSISTED_KEY = 'pidoku:stats-assisted';
const STATS_TIME_KEY = 'pidoku:stats-time';
const STATS_FRAME_KEY = 'pidoku:stats-frame';
const STATS_TUNING_KEY = 'pidoku:stats-tuning';

/** Which puzzles the stats page last counted. */
export function loadStatsSource(): StatsSource {
  const saved = read<StatsSource>(STATS_SOURCE_KEY);
  return saved === 'daily' || saved === 'random' ? saved : 'all';
}

export function saveStatsSource(source: StatsSource): void {
  write(STATS_SOURCE_KEY, source);
}

/** Whether the stats page last counted solves with hints or auto notes. Off unless turned on. */
export function loadStatsIncludeAssisted(): boolean {
  return read<boolean>(STATS_ASSISTED_KEY) === true;
}

export function saveStatsIncludeAssisted(include: boolean): void {
  write(STATS_ASSISTED_KEY, include);
}

/** Whether the stats page last went by total times (with penalties) or raw ones. */
export function loadStatsTime(): TimeKind {
  const saved = read<unknown>(STATS_TIME_KEY);
  return TIME_KINDS.find((k) => k === saved) ?? 'total';
}

export function saveStatsTime(kind: TimeKind): void {
  write(STATS_TIME_KEY, kind);
}

/** How far back the stats page's times chart last went. */
export function loadStatsFrame(): TimeFrame {
  const saved = read<unknown>(STATS_FRAME_KEY);
  return TIME_FRAMES.find((f) => f === saved) ?? 'all';
}

export function saveStatsFrame(frame: TimeFrame): void {
  write(STATS_FRAME_KEY, frame);
}

/** How a supporter last tuned the stats page's times (stats/tuning.ts), checked as it's read. */
export function loadTuning(): Tuning {
  return parseTuning(read<unknown>(STATS_TUNING_KEY));
}

export function saveTuning(tuning: Tuning): void {
  write(STATS_TUNING_KEY, tuning);
}
