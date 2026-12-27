import type { DailyPuzzles, StatsSource, Streak } from '../api/client';
import type { Cosmetics } from '../game/cosmetics';
import type { SavedProgress } from '../game/game';
import type { Hint } from '../game/hints';
import type { PuzzleDef } from '../game/puzzleFile';
import { TIME_KINDS, type TimeKind } from '../stats/solveStats';
import { TIME_FRAMES, type TimeFrame } from '../stats/timeFrame';
import { parseTuning, type Tuning } from '../stats/tuning';
import { clearSolves } from './solveHistory';

const PROGRESS_PREFIX = 'pidoku:progress:';
const CUSTOM_PUZZLES_KEY = 'pidoku:custom-puzzles';
const DAILIES_KEY = 'pidoku:dailies';
const PENDING_COMPLETIONS_KEY = 'pidoku:pending-completions';
const RESULT_PREFIX = 'pidoku:result:';
const HINT_PREFIX = 'pidoku:hint:';
const STREAK_KEY = 'pidoku:streak';
const NAME_PROMPT_DISMISSED_KEY = 'pidoku:name-prompt-dismissed';
const GOOGLE_PROMPT_DISMISSED_KEY = 'pidoku:google-prompt-dismissed';
const LEADERBOARD_SCOPE_KEY = 'pidoku:leaderboard-scope';
const LEADERBOARD_RANKING_KEY = 'pidoku:leaderboard-ranking';
const LEADERBOARD_AUTO_NOTES_KEY = 'pidoku:leaderboard-auto-notes';
const STATS_SOURCE_KEY = 'pidoku:stats-source';
const STATS_ASSISTED_KEY = 'pidoku:stats-assisted';
const STATS_TIME_KEY = 'pidoku:stats-time';
const STATS_FRAME_KEY = 'pidoku:stats-frame';
const STATS_TUNING_KEY = 'pidoku:stats-tuning';
const BREAKDOWN_ALL_STEPS_KEY = 'pidoku:breakdown-all-steps';
const NOT_STUCK_PREFIX = 'pidoku:not-stuck:';
const HAS_ACCOUNT_KEY = 'pidoku:has-account';
const TUTORIAL_SEEN_KEY = 'pidoku:tutorial-seen';
const PRACTICE_INTRO_SEEN_KEY = 'pidoku:practice-intro-seen';
const COSMETICS_KEY = 'pidoku:cosmetics';
const SUPPORTER_KEY = 'pidoku:supporter';
const MOVED_WITHOUT_GOOGLE_KEY = 'pidoku:moved-without-google';

export function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled (private mode): the game still works, it just won't persist.
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage disabled: there was nothing saved to remove.
  }
}

export function loadProgress(puzzleId: string): SavedProgress | null {
  return read<SavedProgress>(PROGRESS_PREFIX + puzzleId);
}

export function saveProgress(puzzleId: string, progress: SavedProgress): void {
  write(PROGRESS_PREFIX + puzzleId, progress);
}

export function clearProgress(puzzleId: string): void {
  remove(PROGRESS_PREFIX + puzzleId);
}

/**
 * The puzzles played in this browser, oldest first: the Recent list when signed out (see
 * home/recent.ts). Kept under its old key ("Your puzzles"), so the puzzles played before it was
 * renamed are still there.
 */
export function loadRecentPuzzles(): PuzzleDef[] {
  const puzzles = read<PuzzleDef[]>(CUSTOM_PUZZLES_KEY);
  return Array.isArray(puzzles) ? puzzles : [];
}

export function saveRecentPuzzles(puzzles: PuzzleDef[]): void {
  write(CUSTOM_PUZZLES_KEY, puzzles);
}

function savedDailies(): DailyPuzzles[] {
  const saved = read<DailyPuzzles[]>(DAILIES_KEY);
  if (!Array.isArray(saved)) return [];
  return saved.filter((d) => typeof d?.date === 'string' && Array.isArray(d.puzzles) && d.puzzles.length > 0 && d.puzzles.every((p) => Array.isArray(p?.givens)));
}

/** A date's dailies as this browser last fetched them (see home/dailies.ts), or null if it hasn't. */
export function loadDailies(date: string): DailyPuzzles | null {
  return savedDailies().find((d) => d.date === date) ?? null;
}

/** Keeps a date's dailies, and forgets those from before `today`. */
export function saveDailies(dailies: DailyPuzzles, today: string): void {
  write(DAILIES_KEY, [...savedDailies().filter((d) => d.date !== dailies.date && d.date >= today), dailies]);
}

/** A solved puzzle the API hasn't been told about yet (see api/completions.ts). */
export interface PendingCompletion {
  attemptId: number;
  grid: number[];
  mistakes: number;
  /** The game's own timer. Missing from solves saved before it was recorded. */
  activeMs?: number;
  /** When it was solved (Date.now()), so the API can take the delay off the time. Missing from solves saved before milestone 4. */
  solvedAt?: number;
  /** The player used Auto notes. */
  autoNotesUsed?: boolean;
  /** The solve's digits and hint times, as logged in this browser (see api/completions.ts). */
  placements?: [number, number, number][];
  hints?: number[];
}

export function loadPendingCompletions(): PendingCompletion[] {
  const pending = read<PendingCompletion[]>(PENDING_COMPLETIONS_KEY);
  return Array.isArray(pending) ? pending : [];
}

export function savePendingCompletions(pending: PendingCompletion[]): void {
  write(PENDING_COMPLETIONS_KEY, pending);
}

/** A solve as the server recorded it, kept so reopening a solved puzzle shows the recorded time. */
export interface RecordedResult {
  elapsedMs: number;
  late: boolean;
}

export function loadResult(puzzleId: string): RecordedResult | null {
  return read<RecordedResult>(RESULT_PREFIX + puzzleId);
}

export function saveResult(puzzleId: string, result: RecordedResult): void {
  write(RESULT_PREFIX + puzzleId, result);
}

export function clearResult(puzzleId: string): void {
  remove(RESULT_PREFIX + puzzleId);
}

/** The hint on screen and the board it was given for, kept so it's still there after leaving the puzzle. */
export interface SavedHint {
  values: number[];
  hint: Hint;
}

export function loadHint(puzzleId: string): SavedHint | null {
  return read<SavedHint>(HINT_PREFIX + puzzleId);
}

/** Saves the hint on screen, or forgets it (null). */
export function saveHint(puzzleId: string, hint: SavedHint | null): void {
  if (hint) write(HINT_PREFIX + puzzleId, hint);
  else remove(HINT_PREFIX + puzzleId);
}

/**
 * The streak as last fetched, shown on the home screen while it's fetched again, with the
 * player's local date when it was fetched (YYYY-MM-DD).
 */
export type CachedStreak = Streak & { asOf: string };

/**
 * Whether this browser has signed in before, so it has an account worth sending a token for. Lets
 * the home screen ask for friends' numbers without loading the Firebase SDK, or creating an
 * account, for a first-time visitor. Players from before this flag existed have a cached streak.
 */
export function hasAccount(): boolean {
  return read<boolean>(HAS_ACCOUNT_KEY) === true || loadStreak() !== null;
}

export function markHasAccount(): void {
  write(HAS_ACCOUNT_KEY, true);
}

export function loadStreak(): CachedStreak | null {
  return read<CachedStreak>(STREAK_KEY);
}

export function saveStreak(streak: CachedStreak): void {
  write(STREAK_KEY, streak);
}

/**
 * Whether this browser has seen the tutorial (or skipped it), so it isn't shown before every first
 * puzzle. A browser that played before the tutorial existed counts as having seen it.
 */
export function isTutorialSeen(): boolean {
  if (read<boolean>(TUTORIAL_SEEN_KEY) === true || hasAccount()) return true;
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).some((k) => k?.startsWith(PROGRESS_PREFIX));
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  write(TUTORIAL_SEEN_KEY, true);
}

/** Whether this browser has been through practice's "Reading the board", so it stops being pushed. */
export function isPracticeIntroSeen(): boolean {
  return read<boolean>(PRACTICE_INTRO_SEEN_KEY) === true;
}

export function markPracticeIntroSeen(): void {
  write(PRACTICE_INTRO_SEEN_KEY, true);
}

/** Whether the player chose not to pick a display name when asked. */
export function isNamePromptDismissed(): boolean {
  return read<boolean>(NAME_PROMPT_DISMISSED_KEY) === true;
}

export function dismissNamePrompt(): void {
  write(NAME_PROMPT_DISMISSED_KEY, true);
}

/** Whether the player chose not to sign in with Google when it was suggested under a result. */
export function isGooglePromptDismissed(): boolean {
  return read<boolean>(GOOGLE_PROMPT_DISMISSED_KEY) === true;
}

export function dismissGooglePrompt(): void {
  write(GOOGLE_PROMPT_DISMISSED_KEY, true);
}

/** Which leaderboard the player last looked at: everyone's times or just friends'. */
export type LeaderboardScope = 'everyone' | 'friends';

export function loadLeaderboardScope(): LeaderboardScope {
  return read<LeaderboardScope>(LEADERBOARD_SCOPE_KEY) === 'friends' ? 'friends' : 'everyone';
}

export function saveLeaderboardScope(scope: LeaderboardScope): void {
  write(LEADERBOARD_SCOPE_KEY, scope);
}

/** How the leaderboard was last ranked: fastest overall, or fastest with no mistakes. */
export type LeaderboardRanking = 'fastest' | 'clean';

export function loadLeaderboardRanking(): LeaderboardRanking {
  return read<LeaderboardRanking>(LEADERBOARD_RANKING_KEY) === 'clean' ? 'clean' : 'fastest';
}

export function saveLeaderboardRanking(ranking: LeaderboardRanking): void {
  write(LEADERBOARD_RANKING_KEY, ranking);
}

/** Whether the leaderboard last showed solves that used Auto notes; hidden until the player shows them. */
export function loadLeaderboardShowAutoNotes(): boolean {
  return read<boolean>(LEADERBOARD_AUTO_NOTES_KEY) === true;
}

export function saveLeaderboardShowAutoNotes(show: boolean): void {
  write(LEADERBOARD_AUTO_NOTES_KEY, show);
}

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

/** Whether a puzzle's breakdown last showed every step rather than only the key ones. Off unless turned on. */
export function loadBreakdownAllSteps(): boolean {
  return read<boolean>(BREAKDOWN_ALL_STEPS_KEY) === true;
}

export function saveBreakdownAllSteps(all: boolean): void {
  write(BREAKDOWN_ALL_STEPS_KEY, all);
}

/** What the player has said about where they weren't stuck in a puzzle's solve (see breakdown/notStuck.ts), by the moves' times on the game clock. */
export interface NotStuck {
  /** All of the moves they weren't stuck before, as far as this browser knows. */
  times: number[];
  /** Of those, the ones their account may not have yet. */
  add: number[];
  /** Ones they took back that their account may still have. */
  back: number[];
}

/** What this browser has of it; null when nothing was said here. */
export function loadNotStuck(shareCode: string): NotStuck | null {
  const saved = read<unknown>(NOT_STUCK_PREFIX + shareCode.toUpperCase());
  const numbers = (value: unknown) => (Array.isArray(value) ? value.filter((t): t is number => typeof t === 'number') : []);
  // Just the times, before accounts kept them.
  if (Array.isArray(saved)) return { times: numbers(saved), add: numbers(saved), back: [] };
  const { times, add, back } = (saved ?? {}) as { times?: unknown; add?: unknown; back?: unknown };
  return Array.isArray(times) ? { times: numbers(times), add: numbers(add), back: numbers(back) } : null;
}

export function saveNotStuck(shareCode: string, word: NotStuck): void {
  if (word.times.length + word.add.length + word.back.length === 0) remove(NOT_STUCK_PREFIX + shareCode.toUpperCase());
  else write(NOT_STUCK_PREFIX + shareCode.toUpperCase(), word);
}

/** Forgets where the player said they weren't stuck, in every puzzle: with the record of their solves, on signing out. */
export function clearNotStuck(): void {
  removeAll(NOT_STUCK_PREFIX);
}

/** The player's theme, ink, digit style and celebration, as saved (see game/cosmetics.ts). */
export function loadCosmetics(): unknown {
  return read<unknown>(COSMETICS_KEY);
}

export function saveCosmetics(cosmetics: Cosmetics): void {
  write(COSMETICS_KEY, cosmetics);
}

/**
 * Whether the player had a supporter badge when the API last said: so a supporter's theme shows
 * right away, and offline, without waiting for `/api/players/me`.
 */
export function loadSupporterFlag(): boolean {
  return read<boolean>(SUPPORTER_KEY) === true;
}

export function saveSupporterFlag(supporter: boolean): void {
  write(SUPPORTER_KEY, supporter);
}

/**
 * Whether the player gave up their progress on pidoku.web.app rather than sign in with Google
 * (see app/MoveScreen.tsx): pidoku.com then keeps offering the way back until they sign in.
 */
export function movedWithoutGoogle(): boolean {
  return read<boolean>(MOVED_WITHOUT_GOOGLE_KEY) === true;
}

export function setMovedWithoutGoogle(moved: boolean): void {
  if (moved) write(MOVED_WITHOUT_GOOGLE_KEY, true);
  else remove(MOVED_WITHOUT_GOOGLE_KEY);
}

/** Forgets everything Pidoku keeps in this browser: progress, results, puzzles, settings. */
export function clearAllLocalData(): void {
  removeAll('pidoku:');
  void clearSolves();
}

function removeAll(prefix: string): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k): k is string => k?.startsWith(prefix) ?? false);
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // Storage disabled: nothing was kept.
  }
}

/**
 * Forgets what belongs to the player rather than to this browser, after switching to another
 * account: its streak, whether it said no to picking a name, and whether it's a supporter.
 *
 * The record of how puzzles were solved here (solveHistory) stays: after a Google sign-in that
 * switches accounts, the anonymous player's games are moved into the Google one, so those solves
 * are still this player's. Signing out clears it (see AccountPage), as does deleting the account.
 */
export function clearPlayerCaches(): void {
  for (const key of [STREAK_KEY, NAME_PROMPT_DISMISSED_KEY, GOOGLE_PROMPT_DISMISSED_KEY, SUPPORTER_KEY]) remove(key);
}
