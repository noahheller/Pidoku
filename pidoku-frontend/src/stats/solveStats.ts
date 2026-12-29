import { localDate } from '../game/daily';
import { DIFFICULTIES, type Difficulty } from '../game/difficulty';
import { formatTime } from '../game/format';
import type { StatsSolve } from './api';
import { median } from './tuning';

/**
 * The stats page's sums, over every puzzle the player has finished. The server says which solve of
 * a puzzle counts (`counts`, as leaderboards do); play time and digits written go by all of them.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back "recent" goes, for the trend. */
export const RECENT_DAYS = 30;

/** The time leaderboards rank, with what mistakes and hints added, or the game's clock alone. */
export const TIME_KINDS = ['total', 'raw'] as const;
export type TimeKind = (typeof TIME_KINDS)[number];

/** Which puzzles the stats page counts: all, dailies only, or random ones only. */
export type StatsSource = 'all' | 'daily' | 'random';

/** One difficulty on the stats page. Times are ranked times, penalties included. */
export interface DifficultyStats {
  difficulty: Difficulty;
  /** Solves counted: each puzzle's first solve, of the chosen source, assisted ones only if asked for. */
  solved: number;
  /** Solves with hints or auto notes, counted or not. */
  assisted: number;
  /** Null when nothing is counted. */
  averageMs: number | null;
  medianMs: number | null;
  bestMs: number | null;
  /** Counted solves with no mistakes and no hints. */
  cleanSolves: number;
  averageMistakes: number;
  /** Counted solves in the last 30 days, and their average (null when there are none). */
  recentSolved: number;
  recentAverageMs: number | null;
}

export function timeOf(s: StatsSolve, kind: TimeKind): number {
  return kind === 'raw' ? s.gameMs : s.gameMs + s.mistakePenaltyMs + s.hintPenaltyMs;
}

/** With hints or auto notes. */
export function isAssisted(s: Pick<StatsSolve, 'hintsUsed' | 'autoNotes'>): boolean {
  return s.hintsUsed > 0 || s.autoNotes;
}

/** The solves averages go by: each puzzle's first, from the chosen source. */
export function countedFrom(solves: readonly StatsSolve[], source: StatsSource): StatsSolve[] {
  return solves.filter((s) => s.counts && (source === 'all' || (source === 'daily' ? s.daily : s.random)));
}

/** Per difficulty, easiest first; only those with a solve of the source, counted or not. */
export function summarize(solves: readonly StatsSolve[], source: StatsSource, includeAssisted: boolean, now: Date, kind: TimeKind = 'total'): DifficultyStats[] {
  const from = countedFrom(solves, source);
  const recentFrom = now.getTime() - RECENT_DAYS * DAY_MS;
  return DIFFICULTIES.flatMap((difficulty) => {
    const all = from.filter((s) => s.difficulty === difficulty);
    if (all.length === 0) return [];
    const counted = all.filter((s) => includeAssisted || !isAssisted(s));
    const times = counted.map((s) => timeOf(s, kind));
    const recent = counted.filter((s) => Date.parse(s.completedAt) >= recentFrom).map((s) => timeOf(s, kind));
    return [
      {
        difficulty,
        solved: counted.length,
        assisted: all.filter(isAssisted).length,
        averageMs: mean(times),
        medianMs: times.length === 0 ? null : Math.round(median(times)),
        bestMs: times.length === 0 ? null : Math.min(...times),
        cleanSolves: counted.filter((s) => s.mistakes === 0 && s.hintsUsed === 0).length,
        averageMistakes: counted.length === 0 ? 0 : sum(counted.map((s) => s.mistakes)) / counted.length,
        recentSolved: recent.length,
        recentAverageMs: mean(recent),
      },
    ];
  });
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.round(sum(values) / values.length);
}

/** The difficulty with the most of these solves, the easier of two alike; null for none. */
export function mostPlayed(solves: readonly StatsSolve[]): Difficulty | null {
  let best: Difficulty | null = null;
  let most = 0;
  for (const d of DIFFICULTIES) {
    const n = solves.filter((s) => s.difficulty === d).length;
    if (n > most) [best, most] = [d, n];
  }
  return best;
}

/** "6 h 54 min", "54 min", "under a minute". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return ms > 0 ? 'under a minute' : '0 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export interface PlayTime {
  /** Finished puzzles, replays too, and the time so far on unfinished ones. */
  totalMs: number;
  longest: StatsSolve | null;
  typicalMs: number | null;
  /** Easiest first, only those played. */
  byDifficulty: { difficulty: Difficulty; ms: number; solves: number }[];
}

export function playTime(solves: readonly StatsSolve[], unfinishedMs: number): PlayTime {
  return {
    totalMs: sum(solves.map((s) => s.gameMs)) + unfinishedMs,
    longest: solves.reduce<StatsSolve | null>((a, s) => (a === null || s.gameMs > a.gameMs ? s : a), null),
    typicalMs: solves.length === 0 ? null : median(solves.map((s) => s.gameMs)),
    byDifficulty: DIFFICULTIES.flatMap((difficulty) => {
      const of = solves.filter((s) => s.difficulty === difficulty);
      return of.length === 0 ? [] : [{ difficulty, ms: sum(of.map((s) => s.gameMs)), solves: of.length }];
    }),
  };
}

export interface CalendarDay {
  /** YYYY-MM-DD, the player's own date. */
  date: string;
  ms: number;
  solves: number;
}

/** The last `weeks` weeks, Monday first, up to today: a week each, the last one cut short at today. By the day a puzzle was finished. */
export function calendar(solves: readonly StatsSolve[], now: Date, weeks: number): CalendarDay[][] {
  const days = new Map<string, CalendarDay>();
  for (const s of solves) {
    const date = localDate(new Date(s.completedAt));
    const day = days.get(date) ?? { date, ms: 0, solves: 0 };
    days.set(date, { date, ms: day.ms + s.gameMs, solves: day.solves + 1 });
  }
  const back = mondayFirst(now) + 7 * (weeks - 1);
  const grid: CalendarDay[][] = [];
  for (let i = 0; i <= back; i++) {
    // By calendar date, not by adding 24 h: days are 23 or 25 hours long when the clocks change.
    const date = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back + i));
    if (i % 7 === 0) grid.push([]);
    grid[grid.length - 1].push(days.get(date) ?? { date, ms: 0, solves: 0 });
  }
  return grid;
}

/** 0 for a day without play, then 1 to 4. */
export function calendarLevel(ms: number): number {
  if (ms <= 0) return 0;
  const minutes = ms / 60_000;
  return minutes < 10 ? 1 : minutes < 30 ? 2 : minutes < 60 ? 3 : 4;
}
export const CALENDAR_LEVELS = ['None', 'Under 10 min', '10–30 min', '30–60 min', 'Over an hour'] as const;

/** 0 for Monday to 6 for Sunday. */
function mondayFirst(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** How many puzzles were finished in each hour of the day (24) and on each weekday (7, Monday first), in the browser's time zone. */
export function whenPlayed(solves: readonly StatsSolve[]): { hours: number[]; weekdays: number[] } {
  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  for (const s of solves) {
    const at = new Date(s.completedAt);
    hours[at.getHours()]++;
    weekdays[mondayFirst(at)]++;
  }
  return { hours, weekdays };
}

/** Where ranked time went: solving, then what mistakes and hints added. */
export function timeSplit(solves: readonly StatsSolve[]): { solvingMs: number; mistakesMs: number; hintsMs: number } {
  return {
    solvingMs: sum(solves.map((s) => s.gameMs)),
    mistakesMs: sum(solves.map((s) => s.mistakePenaltyMs)),
    hintsMs: sum(solves.map((s) => s.hintPenaltyMs)),
  };
}

export interface Odometer {
  /** Digits written on finished puzzles. */
  digits: number;
  /** That many digits of π, less the 3 in front. */
  places: number;
  milestone: number;
  /** When the milestone comes at the last 30 days' rate; null without recent solves, or more than 3 years off. */
  due: Date | null;
}

/** π's own digits, a longer run each time. */
const MILESTONES = [31, 314, 3_141, 31_415, 314_159, 3_141_592];

export function odometer(solves: readonly StatsSolve[], now: Date): Odometer {
  const digits = digitsWritten(solves);
  const milestone = MILESTONES.find((m) => m > digits) ?? 31_415_926;
  const recent = solves.filter((s) => Date.parse(s.completedAt) >= now.getTime() - RECENT_DAYS * DAY_MS);
  // A new player's rate is over the days they've played, but a first day alone says little.
  const first = solves.length === 0 ? now.getTime() : Date.parse(solves[0].completedAt);
  const days = Math.min(RECENT_DAYS, Math.max(7, (now.getTime() - first) / DAY_MS));
  const perDay = digitsWritten(recent) / days;
  const daysLeft = (milestone - digits) / perDay;
  return { digits, places: Math.max(0, digits - 1), milestone, due: daysLeft <= 3 * 365 ? new Date(now.getTime() + daysLeft * DAY_MS) : null };
}

export function digitsWritten(solves: readonly StatsSolve[]): number {
  return sum(solves.map((s) => s.digits));
}

/** 3:14.159, in ms. */
export const PI_TIME_MS = 194_159;

export interface Curiosities {
  /** The solve whose time came closest to 3:14.159. */
  closestToPi: StatsSolve;
  /** Solves that took a prime number of seconds, and the slowest of them. */
  primes: { count: number; largest: StatsSolve } | null;
  /** The latest whose time reads the same backward, like 12:21. */
  palindromes: { count: number; latest: StatsSolve } | null;
}

/** Null without solves. By the time the game showed, before penalties. */
export function curiosities(solves: readonly StatsSolve[]): Curiosities | null {
  if (solves.length === 0) return null;
  const off = (s: StatsSolve) => Math.abs(s.gameMs - PI_TIME_MS);
  const primes = solves.filter((s) => isPrime(Math.floor(s.gameMs / 1000)));
  const palindromes = solves.filter((s) => isPalindrome(formatTime(s.gameMs)));
  return {
    closestToPi: solves.reduce((a, s) => (off(s) < off(a) ? s : a)),
    primes: primes.length === 0 ? null : { count: primes.length, largest: primes.reduce((a, s) => (s.gameMs > a.gameMs ? s : a)) },
    palindromes: palindromes.length === 0 ? null : { count: palindromes.length, latest: palindromes[palindromes.length - 1] },
  };
}

export function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

function isPalindrome(time: string): boolean {
  const digits = time.replaceAll(':', '');
  return digits === [...digits].reverse().join('');
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const STEPS = [5, 10, 15, 30].map((s) => s * SECOND).concat([1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 1440].map((m) => m * MINUTE));

/** Round times for an axis from 0 to at least `max`, about `count` apart at most. */
export function timeTicks(max: number, count = 5): number[] {
  const step = STEPS.find((s) => max / s <= count) ?? Math.ceil(max / count);
  const ticks = [];
  for (let t = 0; t < max + step; t += step) ticks.push(t);
  return ticks;
}

/** Round times for a logarithmic axis around these times, at least one on either side. */
export function logTicks(min: number, max: number): number[] {
  const round = [1, 2, 5, 10, 15, 30].map((s) => s * SECOND).concat([1, 2, 4, 8, 15, 30, 60, 120, 240, 480, 1440, 43_200].map((m) => m * MINUTE));
  const from = Math.max(0, round.findLastIndex((t) => t <= min));
  const to = round.findIndex((t) => t >= max);
  const ticks = round.slice(from, to === -1 ? undefined : to + 1);
  return ticks.length > 1 ? ticks : round.slice(Math.max(0, from - 1), from + 1);
}

export interface Bin {
  from: number;
  to: number;
  count: number;
}

/** A histogram of times: round bins, evenly wide on the axis they're drawn on. */
export function histogram(times: readonly number[], log: boolean): Bin[] {
  if (times.length === 0) return [];
  const min = Math.min(...times);
  const max = Math.max(...times);
  let edges: number[];
  if (log) {
    // Each a quarter longer than the last, which is about as fine as a few dozen solves can fill.
    const ratio = 1.25;
    const first = Math.floor(Math.log(Math.max(1, min)) / Math.log(ratio));
    const last = Math.floor(Math.log(Math.max(1, max)) / Math.log(ratio)) + 1;
    edges = Array.from({ length: last - first + 1 }, (_, i) => ratio ** (first + i));
  } else {
    const step = STEPS.find((s) => (max - min) / s <= 10) ?? (max - min) / 10;
    const first = Math.floor(min / step);
    const last = Math.floor(max / step) + 1;
    edges = Array.from({ length: last - first + 1 }, (_, i) => step * (first + i));
  }
  const bins = edges.slice(0, -1).map((from, i) => ({ from, to: edges[i + 1], count: 0 }));
  for (const t of times) bins[Math.max(0, bins.findLastIndex((b) => b.from <= t))].count++;
  return bins;
}
