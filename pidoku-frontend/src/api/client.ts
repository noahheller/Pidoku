import { capitalize } from '../game/format';
import type { PuzzleDef } from '../game/puzzleFile';
import { cachedIdToken, existingIdToken, idToken } from './auth';

/**
 * The Pidoku API. URLs are relative: in production Firebase Hosting rewrites /api/** to Cloud Run
 * (firebase.json), and in development Vite proxies /api to the API on :8080 (vite.config.ts).
 */

/**
 * Pings the liveness check so a scaled-to-zero Cloud Run instance starts booting while the app
 * loads and signs in, rather than on the player's first uncached request. Liveness doesn't query
 * the database, so pinging a running instance doesn't wake Neon; a cold start does, but on a
 * background thread while the JVM starts (DatabaseWarmup in the API). Fire and forget: failures
 * don't matter.
 */
export function warmUpApi(): void {
  fetch('/actuator/health/liveness', { cache: 'no-store' }).catch(() => {});
}

export const DIFFICULTIES = ['trivial', 'easy', 'medium', 'hard', 'expert', 'fiendish'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** A puzzle as the API sends it (pidoku-api's PuzzleResponse). */
export interface ApiPuzzle {
  id: number;
  shareCode: string;
  difficulty: Difficulty;
  size: number;
  givens: number[];
  solution: number[];
  clueCount: number;
  score: number;
  dependency: number;
  hardestStrategy: string;
  /** The date (YYYY-MM-DD) the puzzle is the daily for, or null if it isn't a daily. */
  dailyDate: string | null;
}

/** One go at a puzzle, timed by the server (pidoku-api's AttemptResponse). */
export interface Attempt {
  id: number;
  puzzleId: number;
  /** ISO timestamps; `completedAt` and `elapsedMs` are null until the attempt is completed. */
  startedAt: string;
  completedAt: string | null;
  elapsedMs: number | null;
  mistakes: number;
  /** Hint steps revealed. */
  hintsUsed: number;
  /** Time added for hints so far. */
  hintPenaltyMs: number;
  /** What leaderboards add to the time: 12 s x recorded mistakes² plus `hintPenaltyMs`. */
  penaltyMs: number;
  /** The client's own timer as sent on completion; null if it wasn't sent. */
  activeMs: number | null;
  /** The completion was sent some time after the solve, and the server took that delay off. */
  late: boolean;
  /** The board as last saved from any device (see `saveProgress`), or null if none was. */
  progress: AttemptProgress | null;
  /** When the server got `progress` (ISO timestamp), so a device can tell whose copy is newer. */
  progressUpdatedAt: string | null;
  /** The player used Auto notes during the attempt. */
  autoNotesUsed: boolean;
}

/** An unfinished board, so it follows the player to another device (pidoku-api's AttemptProgress). */
export interface AttemptProgress {
  values: number[];
  /** Bitmasks: bit (1 << d) for digit d. */
  notes: number[];
  mistakes: number;
  /** The game's timer so far. */
  activeMs: number;
}

/** The signed-in player (pidoku-api's PlayerResponse). */
export interface Player {
  id: number;
  /** Null until the player picks one. */
  displayName: string | null;
  /** What friends enter (or open as /f/{code}) to add this player. */
  friendCode: string;
  /** Who can see their profile. */
  profileVisibility: ProfileVisibility;
  /** Who can see their puzzle history on it. */
  historyVisibility: ProfileVisibility;
  createdAt: string;
  /** When they first supported Pidoku on Ko-fi (ISO timestamp); null if they don't have a supporter badge. */
  supporterSince: string | null;
  /** They've signed in with Google, which sending friend requests and hosting parties need. */
  google: boolean;
}

/** A single-use code to paste into a Ko-fi message (pidoku-api's SupporterCode). */
export interface SupporterCode {
  code: string;
  /** When it stops working (ISO timestamp). */
  expiresAt: string;
}

/** Who can see a player's profile (or their puzzle history on it): any player, only their friends, or no one else. */
export type ProfileVisibility = 'public' | 'friends' | 'private';

/** One of the player's friends (pidoku-api's Friend). */
export interface Friend {
  /** Their player id, for removing them. */
  id: number;
  displayName: string | null;
  /** Their current daily streak, as of the player's own date; null if it wasn't asked for. */
  currentStreak: number | null;
}

/** The difficulties each day has a daily of, easiest first (`pidoku.daily.difficulties` in the API). */
export const DAILY_DIFFICULTIES = ['easy', 'medium', 'hard', 'expert', 'fiendish'] as const satisfies readonly Difficulty[];

/** One player's ranked solve of a puzzle (pidoku-api's Leaderboard.Entry). */
export interface LeaderboardEntry {
  /** 1 for the fastest; equal times share a rank. */
  rank: number;
  displayName: string | null;
  /** Their player id, if the player may open their profile; null otherwise. */
  profileId: number | null;
  /** The game's solve time (the server's for solves without one). */
  elapsedMs: number;
  /** Added to `elapsedMs` for mistakes and hints; the sum is what's ranked. */
  penaltyMs: number;
  mistakes: number;
  /** Hint steps revealed. */
  hintsUsed: number;
  /** The player used Auto notes (Expert and Fiendish). A marker only: no penalty, and it still ranks as clean. */
  autoNotesUsed: boolean;
  /** Sent late, so the time is partly what the player's device claimed. */
  late: boolean;
  /** The signed-in player's own solve. */
  you: boolean;
  /** The fastest solve with no mistakes and no hints on this board. */
  fastestClean: boolean;
  /** The player supports Pidoku on Ko-fi. Never affects the rank. */
  supporter: boolean;
  /** Their player id, to send them a friend request; only for viewers signed in with Google, never on their own entry. */
  playerId: number | null;
  /** They're one of the viewer's friends. */
  friend: boolean;
}

/** The fastest solves of one puzzle, a daily or any other (pidoku-api's Leaderboard). */
export interface Leaderboard {
  /** The date the puzzle is the daily for; null if it isn't a daily. */
  date: string | null;
  difficulty: Difficulty;
  /** The puzzle's share code. */
  shareCode: string;
  friendsOnly: boolean;
  /** Only solves with no mistakes and no hints are ranked. */
  cleanOnly: boolean;
  /** Solves that used Auto notes are ranked; when false only the viewer's own such solve is. */
  autoNotesShown: boolean;
  /** Everyone ranked, including those beyond `entries`. */
  total: number;
  /** The fastest, best first (at most 50). */
  entries: LeaderboardEntry[];
  /** The player's own entry, also when it's beyond `entries`; null if they haven't solved it. */
  you: LeaderboardEntry | null;
  /** The fastest solve with no mistakes and no hints, also when beyond `entries`; null if there's none. */
  fastestClean: LeaderboardEntry | null;
  /**
   * The viewer hasn't signed in with Google, so only they and their friends see their solve here:
   * leaderboards rank only Google accounts for everyone. False when signed out.
   */
  signInToRank: boolean;
}

/** Which leaderboard: whose times, and whether solves with mistakes count. */
export interface LeaderboardFilter {
  friendsOnly: boolean;
  /** Rank only solves with no mistakes. */
  cleanOnly: boolean;
  /** Also rank other players' solves that used Auto notes (hidden by default). Optional: false when left out. */
  autoNotes?: boolean;
}

/** The player's run of consecutive dates with a solved daily (pidoku-api's Streak). */
export interface Streak {
  /** Ends today, or yesterday if today has no solve yet; 0 if neither has one. */
  current: number;
  best: number;
  solvedToday: boolean;
}

/** What the game reports when a puzzle is solved. */
export interface Completion {
  /** The finished grid, flat and row-major. */
  grid: number[];
  mistakes: number;
  /** The game's own timer, which pauses while the tab is hidden. */
  activeMs?: number;
  /** How long ago the puzzle was solved, for a completion that couldn't be sent at the time. */
  lateByMs?: number;
  /** The player used Auto notes. */
  autoNotesUsed?: boolean;
  /** The solve's digits, `[t, cell, digit]` (0 for an erase), on the game clock; kept for a supporter. */
  placements?: [number, number, number][];
  /** When hint steps were taken, on the game clock. */
  hints?: number[];
}

export interface DailyPuzzles {
  /** The date these are the dailies for (the player's local date), as YYYY-MM-DD. */
  date: string;
  /** One per daily difficulty, easiest first. */
  puzzles: PuzzleDef[];
}

/** A failed API call, with a message fit to show the player. */
export class ApiError extends Error {
  /** The HTTP status, or null when the API couldn't be reached at all. */
  readonly status: number | null;
  /** The problem details body the API sent with the error, if any (e.g. a drill limit's `nextDrillAt`). */
  readonly problem: Record<string, unknown> | null;

  constructor(message: string, status: number | null, problem: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }
}

/** What to tell the player about a failed call: an ApiError's message is written for them. */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Whether the API refused a request for good (a 4xx), so sending it again won't help, as opposed
 * to not being reachable, timing out, being busy (429) or not accepting the sign-in right now (401).
 */
export function isRefusedForGood(e: unknown): boolean {
  return e instanceof ApiError && e.status !== null && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429;
}

/**
 * One date's daily puzzles (YYYY-MM-DD): everyone gets the same puzzles for the same calendar
 * date. The API only serves dates that are today somewhere in the world, so this is for the
 * player's own date (see useDaily), or a daily opened around midnight.
 */
export async function fetchDailyOn(date: string, signal?: AbortSignal): Promise<DailyPuzzles> {
  // No ID token here: the response is the same for everyone and comes from the CDN's cache.
  const body = await request<{ date: string; puzzles: ApiPuzzle[] }>(`/api/puzzles/daily/${encodeURIComponent(date)}`, { signal }, "Today's puzzles aren't ready yet. Try again in a little while.");
  // dailyDate comes with each puzzle, but the response's date is the same thing.
  return { date: body.date, puzzles: body.puzzles.map((p) => toPuzzleDef({ ...p, dailyDate: p.dailyDate ?? body.date })) };
}

/** A solve time on a daily card (pidoku-api's DailySummary.Time). */
export interface SummaryTime {
  displayName: string | null;
  /** The ranked time, with the penalties for mistakes and hints included. */
  elapsedMs: number;
  you: boolean;
}

/** One daily's numbers for its card on the home screen (pidoku-api's DailySummary.Daily). */
export interface DailyStats {
  difficulty: Difficulty;
  /** How many players have solved it. */
  solved: number;
  /** The fastest solve; null if no one has solved it. */
  fastest: SummaryTime | null;
  /** How many of the player's friends have solved it; null when signed out. */
  friendsSolved: number | null;
  /** The fastest solve by the player or a friend; null when signed out or none of them has. */
  friendsFastest: SummaryTime | null;
  /** The player's own first solve, from any device; null when signed out or not solved. */
  yours: YourSolve | null;
}

/** The player's own solve of a daily (pidoku-api's DailySummary.YourSolve). */
export interface YourSolve {
  /** The game's timer, penalties not included. */
  elapsedMs: number;
  mistakes: number;
  hintsUsed: number;
  hintPenaltyMs: number;
  autoNotesUsed: boolean;
  late: boolean;
}

/**
 * How many have solved each of a date's dailies and the fastest times. Friends' numbers come too
 * for a browser that has signed in before; a first-time visitor isn't signed in for this.
 */
export async function fetchDailySummary(date: string, signal?: AbortSignal): Promise<DailyStats[]> {
  const url = `/api/puzzles/daily/${encodeURIComponent(date)}/summary`;
  return (await withOptionalToken<{ date: string; dailies: DailyStats[] }>(url, await existingIdToken(), signal, BUSY)).dailies;
}

/** The puzzle behind a share link (/p/{shareCode}). */
export async function fetchByShareCode(shareCode: string, signal?: AbortSignal): Promise<PuzzleDef> {
  const body = await request<ApiPuzzle>(`/api/puzzles/${encodeURIComponent(shareCode)}`, { signal }, BUSY);
  return toPuzzleDef(body);
}

/** YYYY-MM-DD in the device's own time zone (toISOString would give the UTC date). */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A puzzle from the random endpoint. */
export interface RandomPuzzle {
  puzzle: PuzzleDef;
  /** The player has started every puzzle of this difficulty, so this is one they've played before. */
  repeat: boolean;
}

/**
 * A random puzzle. Signed in, the API skips puzzles the player has already started, and once
 * they've started them all says the one it sends is a `repeat`. Sign-in is optional here, so if
 * the token is refused the puzzle is fetched without it.
 */
export async function fetchRandom(difficulty: Difficulty, signal?: AbortSignal): Promise<RandomPuzzle> {
  const url = `/api/puzzles/random?difficulty=${encodeURIComponent(difficulty)}`;
  const unavailable = `There are no ${difficulty} puzzles ready right now. Try another difficulty or come back later.`;
  const body = await withOptionalToken<ApiPuzzle & { repeat?: boolean }>(url, await idToken(), signal, unavailable);
  return { puzzle: toPuzzleDef(body), repeat: body.repeat === true };
}

/**
 * Tells the API the player has opened a puzzle, which starts the server's clock on it. Returns
 * the player's unfinished attempt, so opening the puzzle again continues the same one.
 *
 * @param restart true when the player restarted the puzzle, which starts that attempt's clock again
 * @throws ApiError if the player couldn't be signed in or the API refused
 */
export async function startAttempt(puzzleId: number, restart = false): Promise<Attempt> {
  const body = restart ? { puzzleId, restart: true } : { puzzleId };
  return request<Attempt>('/api/attempts', { method: 'POST', body, token: await requireToken() }, BUSY);
}

/** Completes an attempt with the solved grid. The returned `elapsedMs` is the server-measured solve time. */
export async function completeAttempt(attemptId: number, completion: Completion, signal?: AbortSignal): Promise<Attempt> {
  return request<Attempt>(`/api/attempts/${attemptId}/complete`, { method: 'POST', body: completion, token: await requireToken(), signal }, BUSY);
}

/** A row, column or box, 0-based (pidoku-engine's Unit). */
export interface UnitRef {
  type: 'row' | 'column' | 'box';
  index: number;
}

/**
 * One hint step (pidoku-api's HintResponse), in the shape of the tutorial's explained steps. Only
 * what the step reveals is there: 1 the units, 2 also the technique and its pattern, 3 the answer.
 */
export interface Hint {
  step: 1 | 2 | 3;
  units: UnitRef[];
  strategy?: string;
  pattern?: number[];
  blockers?: number[];
  /** The cell to fill (step 3); missing for a step that only clears candidates. */
  cell?: number;
  digit?: number;
  eliminations?: { cell: number; digit: number }[];
  text?: string;
  /** The attempt's totals, this step included. */
  hintsUsed: number;
  hintPenaltyMs: number;
}

/**
 * The next hint step for the board: the next step of the same move as last time, or the first
 * step of a new one. Charged to the attempt (see the leaderboard penalties).
 *
 * @throws ApiError 422 if the board has wrong digits, 409 if there's nothing to hint
 */
export async function fetchHint(attemptId: number, board: { values: number[]; notes: number[] }): Promise<Hint> {
  return request<Hint>(`/api/attempts/${attemptId}/hint`, { method: 'POST', body: board, token: await requireToken() }, BUSY);
}

/**
 * Saves an unfinished attempt's board, so the player can carry on from it on another device.
 *
 * @param keepalive for a save sent as the page is hidden or closed: the request outlives the page,
 *        and uses the token already at hand (nothing is sent if there isn't one)
 * @throws ApiError if it couldn't be saved
 */
export async function saveProgress(attemptId: number, progress: AttemptProgress & { autoNotesUsed: boolean }, keepalive = false): Promise<void> {
  const token = keepalive ? cachedIdToken() : await requireToken();
  if (!token) throw new ApiError("Couldn't sign you in, so this game isn't being saved.", null);
  await request<void>(`/api/attempts/${attemptId}/progress`, { method: 'PUT', body: progress, token, keepalive }, BUSY);
}

/** One of the player's recent puzzles (pidoku-api's RecentPuzzle). */
export interface RecentPuzzle {
  puzzle: PuzzleDef;
  /** False while there's an unfinished attempt at it. */
  completed: boolean;
  /** The solve's time, or the timer as last saved for an unfinished one; null if unknown. */
  timeMs: number | null;
  mistakes: number;
  /** What the leaderboards add to `timeMs` for its mistakes and hints. */
  penaltyMs: number;
  /** Auto notes was used on the attempt shown. */
  autoNotesUsed: boolean;
  /** ISO timestamp. */
  lastPlayedAt: string;
  /** Hint steps taken on the attempt shown. */
  hintsUsed: number;
  /** What those hint steps add (part of `penaltyMs`). */
  hintPenaltyMs: number;
  /** A solve that reached the server after it was made. */
  late: boolean;
}

/**
 * The player's last ten puzzles, unfinished first, from the server so they're the same on every
 * device. Null for a browser that has never signed in (it has no attempts to list); never signs
 * anyone in.
 */
export async function fetchRecent(signal?: AbortSignal): Promise<RecentPuzzle[] | null> {
  const token = await existingIdToken();
  if (!token) return null;
  const body = await request<(Omit<RecentPuzzle, 'puzzle'> & { puzzle: ApiPuzzle })[]>('/api/players/me/recent', { token, signal }, BUSY);
  return body.map((r) => ({ ...r, puzzle: toPuzzleDef(r.puzzle) }));
}

/** An analytics event as the API takes it (pidoku-api's EventController.EventRequest). */
export interface ApiEvent {
  type: 'share' | 'share_arrival' | 'abandoned' | 'tutorial_completed' | 'tutorial_skipped';
  puzzleId?: number;
  detail?: Record<string, string | number | boolean | null>;
  /** ISO timestamp of when it happened. */
  occurredAt: string;
}

/**
 * Sends analytics events (see api/events.ts, which queues them). Signs with the account this
 * browser already has; never signs anyone in.
 *
 * @param keepalive for events sent as the page closes (uses the token already at hand)
 * @returns false if there's no account to send them for yet
 * @throws ApiError if they couldn't be sent
 */
export async function postEvents(events: ApiEvent[], keepalive = false): Promise<boolean> {
  const token = keepalive ? cachedIdToken() : await existingIdToken();
  if (!token) return false;
  await request<void>('/api/events', { method: 'POST', body: events, token, keepalive }, BUSY);
  return true;
}

/** The signed-in player, signing them in (and creating the player) if needed. */
export async function fetchPlayer(signal?: AbortSignal): Promise<Player> {
  return request<Player>('/api/players/me', { token: await requireToken(), signal }, BUSY);
}

/**
 * Sets the name friends see. The server trims it and allows 1–40 characters.
 *
 * @throws ApiError with the server's reason (fit to show) if the name isn't allowed
 */
export async function updateDisplayName(displayName: string): Promise<Player> {
  return request<Player>('/api/players/me', { method: 'PATCH', body: { displayName }, token: await requireToken() }, BUSY);
}

/** Sets who can see the player's profile, or the puzzle history on it. */
export async function updateVisibility(change: { profileVisibility: ProfileVisibility } | { historyVisibility: ProfileVisibility }): Promise<Player> {
  return request<Player>('/api/players/me', { method: 'PATCH', body: change, token: await requireToken() }, BUSY);
}

/**
 * A new single-use code for the player to paste into their Ko-fi message, replacing any they had.
 * The tip it comes with gives them a supporter badge.
 */
export async function createSupporterCode(): Promise<SupporterCode> {
  return request<SupporterCode>('/api/players/me/supporter-code', { method: 'POST', token: await requireToken() }, BUSY);
}

/**
 * Deletes the signed-in player and everything the server keeps about them (attempts, friendships,
 * name). Use `deleteAccount` in auth.ts, which also deletes the sign-in.
 */
export async function deletePlayer(): Promise<void> {
  await request<void>('/api/players/me', { method: 'DELETE', token: await requireToken() }, BUSY);
}

/**
 * Moves the anonymous player whose ID token this is into the signed-in Google player, after this
 * browser switched to a Google account that already had a player: its solves, streak and friends
 * come along, and it leaves the leaderboards.
 */
export async function mergeAnonymousPlayer(anonymousToken: string): Promise<void> {
  await request<void>('/api/players/me/merge', { method: 'POST', body: { anonymousToken }, token: await requireToken() }, BUSY);
}

/** One technique's practice progress (pidoku-api's PracticeResponses.Technique). */
export interface PracticeTechnique {
  /** The engine's name, e.g. NAKED_PAIR. */
  strategy: string;
  lessonDone: boolean;
  /** There are drills of it to practice. */
  drillsAvailable: boolean;
  /** Drills finished (solved or given up on). */
  drillsTried: number;
  drillsSolved: number;
  /** Solved without a wrong answer or a hint. */
  firstTry: number;
}

/** The player's practice page. */
export interface Practice {
  techniques: PracticeTechnique[];
  freeDrills: number;
  /** Drills they can still start in the last 24 hours; null for a supporter (unlimited). */
  drillsLeft: number | null;
  /** When the next free drill comes, if they have none left. */
  nextDrillAt: string | null;
  /** The player has a supporter badge, so the combo lessons are open to them. */
  supporter: boolean;
  /** The combo lessons, cheapest technique first: listed for everyone, open to supporters. */
  combos: PracticeCombo[];
}

/** A combo lesson: the technique, then the single it leaves. */
export interface PracticeCombo {
  strategy: string;
  tier: string;
  done: boolean;
}

/** One stage of a combo board, as the engine wrote it (see practice/combos.ts). */
export interface ApiComboStage {
  strategy: string;
  board: number[];
  notes: number[];
  solution: number[];
  /** Every move that counts. For the single, each comes with its own explanation. */
  moves: ({ cell: number; digit: number; step?: ExplainedMove } | { eliminations: { cell: number; digit: number }[] })[];
  /** The move to show: the solver's. */
  step: ExplainedMove;
}

/** A combo lesson from the API: an example and the boards to try, each the technique then the single. */
export interface ApiComboLesson {
  strategy: string;
  tier: string;
  size: number;
  example: { first: ApiComboStage; then: ApiComboStage };
  practice: { first: ApiComboStage; then: ApiComboStage }[];
}

/** A drill to solve: find a move the technique makes on this board. */
export interface ApiDrill {
  attemptId: number;
  strategy: string;
  size: number;
  /** Digits, 0 for empty. */
  board: number[];
  /** Each cell's candidates as a bitmask (bit 1 << digit), 0 for a filled cell. */
  notes: number[];
  wrongTries: number;
  /** The player has seen every drill of the technique, so this one again. */
  repeat: boolean;
  /** As in Practice, this drill counted. */
  drillsLeft: number | null;
  /** Where to look: the rows, columns and boxes of the solver's move. Shaded for techniques that work on notes. */
  area: UnitRef[];
  /** Hints already looked at (0 to 2), shown again when the drill is picked up. */
  hintsUsed: number;
}

/** A move as the engine explains it (a hint's last step, or a lesson's step). */
export interface ExplainedMove {
  strategy: string;
  units: UnitRef[];
  pattern: number[];
  blockers: number[];
  /** The cell a digit goes in; null for a move that only removes candidates. */
  cell: number | null;
  digit: number | null;
  eliminations: { cell: number; digit: number }[];
  text: string;
}

/** What came of an answer, or of giving up. */
export interface DrillResult {
  verdict: 'CORRECT' | 'NOT_THIS_TECHNIQUE' | 'WRONG' | 'REVEALED';
  wrongTries: number;
  /** The technique's move, once the drill is finished. */
  explanation?: ExplainedMove;
}

/** The player has used their free drills; another frees up at `nextDrillAt`. */
export class DrillLimitError extends ApiError {
  readonly nextDrillAt: string;

  constructor(error: ApiError) {
    super(error.message, error.status, error.problem);
    this.name = 'DrillLimitError';
    this.nextDrillAt = typeof error.problem?.nextDrillAt === 'string' ? error.problem.nextDrillAt : new Date(Date.now() + 86_400_000).toISOString();
  }
}

export async function fetchPractice(signal?: AbortSignal): Promise<Practice> {
  return request<Practice>('/api/practice', { token: await requireToken(), signal }, BUSY);
}

/**
 * A drill of the technique: the player's unfinished one, or a new one.
 *
 * @throws DrillLimitError when they're out of free drills; ApiError 404 if there are none of the technique yet
 */
export async function startDrill(strategy: string): Promise<ApiDrill> {
  try {
    return await request<ApiDrill>('/api/practice/drills', { method: 'POST', body: { strategy }, token: await requireToken() }, BUSY);
  } catch (e) {
    if (e instanceof ApiError && e.status === 429 && e.problem?.nextDrillAt !== undefined) throw new DrillLimitError(e);
    throw e;
  }
}

/** Grades an answer: a digit for a cell, or candidates removed. */
export async function answerDrill(attemptId: number, answer: { cell: number; digit: number } | { eliminations: { cell: number; digit: number }[] }): Promise<DrillResult> {
  return request<DrillResult>(`/api/practice/drills/${attemptId}/answer`, { method: 'POST', body: answer, token: await requireToken() }, BUSY);
}

/**
 * Hint `level` (1 or 2) on a drill: the server records it (a drill solved after a hint isn't first
 * try) and sends the move, which the app reveals a level at a time.
 */
export async function hintDrill(attemptId: number, level: number): Promise<{ hintsUsed: number; explanation: ExplainedMove }> {
  return request(`/api/practice/drills/${attemptId}/hint`, { method: 'POST', body: { level }, token: await requireToken() }, BUSY);
}

/** Gives up on a drill and gets the move to learn from. */
export async function revealDrill(attemptId: number): Promise<DrillResult> {
  return request<DrillResult>(`/api/practice/drills/${attemptId}/reveal`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** Records a technique's lesson as finished. */
export async function completeLesson(strategy: string): Promise<void> {
  await request<void>(`/api/practice/lessons/${encodeURIComponent(strategy)}`, { method: 'PUT', token: await requireToken() }, BUSY);
}

/** A combo lesson, for a supporter. An ApiError with status 403 for anyone else. */
export async function fetchCombo(strategy: string, signal?: AbortSignal): Promise<ApiComboLesson> {
  return request<ApiComboLesson>(`/api/practice/combos/${encodeURIComponent(strategy)}`, { token: await requireToken(), signal }, BUSY);
}

/** A step of a puzzle's breakdown: the move, as a hint's last step shows it, and where it sits in the solve. */
export interface BreakdownStep extends ExplainedMove {
  /** Worth stopping at: an elimination, the single it opens up, a bottleneck or the hardest step. */
  key: boolean;
  /** Cells a single could fill at this point; 0 for an elimination. */
  options: number;
  /** The solver's candidates before the step (bit 1 << digit) when the step needs them; null when the digits alone show it. */
  notes: number[] | null;
}

/** How a puzzle the player has solved breaks down: the route the engine's human solver takes. */
export interface PuzzleBreakdown {
  shareCode: string;
  difficulty: string;
  size: number;
  givens: number[];
  /** The hardest technique it needs, e.g. X_WING. */
  hardestStrategy: string | null;
  stepCount: number;
  /** Steps taken when a single could fill a couple of cells at most. */
  bottlenecks: number;
  /** The techniques it needs and how often, cheapest first. */
  techniques: { strategy: string; tier: string; count: number }[];
  /** The index of the hardest step. */
  hardestStep: number;
  /** The player has a supporter badge, so `steps` is filled in. */
  supporter: boolean;
  /** Every step, in order; null without a supporter badge. */
  steps: BreakdownStep[] | null;
  /** The player's own solve set against the solver's, when there's a log of it; null otherwise. */
  yours: YourSolveBreakdown | null;
}

/** A digit the player wrote (or erased), and what the board needed for it then. */
export interface YourMove {
  /** The game clock (ms) when it went in. */
  t: number;
  cell: number;
  /** 0 for an erase. */
  digit: number;
  correct: boolean;
  /** For a correct digit, the technique that placed it (or the hardest needed to get there); for a wrong one, the move the board needed. Null if unknown, and for an erase. */
  strategy: string | null;
  /** A single placed it straight away; otherwise `strategy` is what the solver needed first. */
  direct: boolean;
  /** Since the previous digit or erase. */
  thinkMs: number;
  /** For a correct digit new to the board, the single that filled its cell. */
  placedBy: string | null;
  /** The eliminations credited to this digit (one technique each): found on the way to it, carried on to later digits. */
  found: string[];
  /** For each of `found`, the candidates it removed: `check` has them set against the player's notes, as a lucky guess doesn't make it. */
  removed: { cell: number; digit: number }[][];
  /**
   * For a correct digit new to the board, the hint steps taken since the last one (a hint stays up
   * until it's used, so they go to the next right digit); else 0. Missing from an older API.
   */
  hintSteps?: number;
  /** For a digit, what the board offered just before it, on the board as the player had it; null for an erase or a digit written again. Missing from an older API. */
  before?: MoveContext | null;
  /** A direct digit no costlier than the cheapest single open: the easiest move there was. */
  cheapest?: boolean;
  /** For a correct digit, what the player's notes back up of it; null for anything else. Missing from an older API. */
  check?: MoveCheck | null;
  /** For a wrong digit, why it was wrong; null for anything else. Missing from an older API. */
  mistake?: MoveMistake | null;
}

/** What the player's notes back up of the eliminations credited to them: only one their notes show is theirs, as a lucky guess gets past it too. */
export interface MoveCheck {
  /** The eliminations their notes showed by this digit and hadn't at the one before. */
  credited: string[];
  /**
   * The digit's `strategy`, an elimination, when their notes still held something it rules out: they
   * guessed, or worked it out in their head. Null otherwise, and when there's no telling (no notes sent,
   * or none in those cells).
   */
  unshown: string | null;
  /**
   * For a digit that needed an elimination their notes don't show, the wrong digit they wrote in the
   * same cell last before it (one the board still allowed, so not a slip): a guess, then. Needs no notes.
   */
  tried: number | null;
}

/** Why a wrong digit was wrong, going by every digit on the board then. */
export interface MoveMistake {
  /** The board already held all the digit's copies, it still allowed it, or there's no telling (digits from another device aren't in the log). */
  why: 'slip' | 'guess' | 'unknown';
  /** For a slip, the row, column or box that held them. */
  clash: { type: 'row' | 'column' | 'box'; index: number } | null;
  /** For a guess, the player's own notes in the cell had ruled the digit out. */
  againstNotes: boolean;
}

/** What the board offered just before one of the player's moves. */
export interface MoveContext {
  /** The easiest move's technique; null when none makes progress. */
  easiest: string | null;
  /** The cell it fills, or null for an elimination. */
  cell: number | null;
  digit: number | null;
  /** How many cells a single could fill (0: the easiest move was an elimination). */
  options: number;
}

/** A move that answers a tip when the player tries it: a digit in a cell, or candidates taken out. */
export interface TipAnswer {
  cell: number | null;
  digit: number | null;
  eliminations: { cell: number; digit: number }[] | null;
}

/** What to look for where the player was stuck longest: the easiest move open just before a long think. */
export interface BreakdownTip {
  /** Index into `moves` of the digit the think came before: their own, the one a hint led to, or a wrong one. */
  move: number;
  /** The move fills the cell the player went on to fill, with its digit (never for a wrong digit). */
  sameCell: boolean;
  /** The move is easier than what the player's digit needed. */
  easier: boolean;
  /** The move, on the board as the player had it then (`notes` the candidates as they could have been, when it needs them). */
  step: BreakdownStep;
  /**
   * The solver's moves after `step`, up to the first that places a digit (each with `then` empty).
   * Unused here now: the server moves the tip on past what the notes show itself (`skipped`).
   */
  then: BreakdownTip[];
  /** The digits on the board then, to try the move on (with `step.notes`, or the digits alone when that's null). Missing from an older API. */
  board?: number[];
  /** Every move that counts as finding it: any single for a digit, every move of its technique for an elimination. */
  answers?: TipAnswer[];
  /** The solver's eliminations before this move that the player's notes already showed (0: the easiest move). Missing from an older API. */
  skipped?: number;
}

/** The player's solve set against the solver's: their longest think for anyone, every move for a supporter. */
export interface YourSolveBreakdown {
  /** Where the log came from: this browser, or a supporter's account. */
  source: 'device' | 'account';
  /** The log doesn't cover every cell: part of the solve was on another device. */
  partial: boolean;
  /** Every digit was analysed in the time allowed. */
  complete: boolean;
  longestThink: { t: number; thinkMs: number; cell: number; strategy: string | null; direct: boolean } | null;
  /** Where the player got stuck: how often and the longest for anyone, every time for a supporter. Missing from an older API. */
  stuck?: StuckSummary;
  /** Null without a supporter badge. */
  moves: YourMove[] | null;
  /** When hint steps were taken; null without a supporter badge. */
  hints: number[] | null;
  /** At the longest stuck moments the player then found the way from; null without a supporter badge. */
  tips: BreakdownTip[] | null;
  /** Where the player filled in notes across the board, found in the notes sent, or earlier in those of a kept solve; null without a supporter badge, missing from an older API. */
  notesPasses?: NotesPass[] | null;
  /** The times of the moves they said they weren't stuck before: those just sent, or else the ones their account has. Null without a supporter badge, missing from an older API. */
  notStuck?: number[] | null;
  /** This is the solve their account keeps, `notStuck` included. Missing from an older API. */
  kept?: boolean;
  /** Whether it's known when they filled in notes across the board; if not, time spent on that can look like being stuck. Missing from an older API. */
  notesKnown?: boolean;
  /** The same as `tips` (at most three between them) for moments that ended in a hint or a wrong digit. Missing from an older API. */
  otherTips?: BreakdownTip[] | null;
}

/** Where the player got stuck, as the engine judges it (on their digits, never their notes). */
export interface StuckSummary {
  count: number;
  /** How many were where the singles had run out and the board needed an elimination. */
  eliminations: number;
  /** Null when they never got stuck. */
  longest: StuckMomentDto | null;
  /** Every one, longest first; null without a supporter badge. */
  moments: StuckMomentDto[] | null;
  /** A find this slow, a digit, counts as stuck: twice the player's usual and 30 s at least. Missing from an older API. */
  thresholdMs?: number;
}

/** A place the player got stuck. */
export interface StuckMomentDto {
  /** Index into `moves`: the digit, or for a guess the wrong digit. */
  move: number;
  t: number;
  cell: number;
  /** The think before it. */
  thinkMs: number;
  unstuck: 'found' | 'hint' | 'guess';
  /** The easiest move on the board then (by the digits and the eliminations credited so far); null if none. */
  wayOn: string | null;
  /** No single was open then: the board needed an elimination. */
  elimination: boolean;
  /** Digits found together, written in a quick run (1 but for such a find). Missing from an older API. */
  digits?: number;
}

/** A stretch with no digits in which the player put notes into at least half the empty cells: left out of their thinks. */
export interface NotesPass {
  /** Index into `moves` of the move it came before. */
  move: number;
  /** The game clock at its first note, and its last. */
  from: number;
  to: number;
}

/** What's sent of the player's own solve: as completions carry it. */
export interface SolveLogBody {
  placements: [number, number, number][];
  hints: number[];
  /** The player's notes as they changed, `[t, cell, mask]` (empty: they took none; missing: we can't tell). Sent for the breakdown only, never kept. */
  notes?: [number, number, number][];
}

/**
 * What the breakdown is sent: this browser's log of the solve, if it has one (else a supporter's
 * kept one is used), the times of moves the player says they weren't stuck before, and of any they
 * take back. Both are changes: a supporter's kept solve keeps them all, whichever device said them.
 */
export type CompareBody = Partial<SolveLogBody> & { notStuck?: number[]; takenBack?: number[] };

/**
 * How a puzzle breaks down: a summary for anyone who solved it, with every step for a supporter.
 * With `log` (this browser's record of the solve), `yours` sets it against the solver's; without
 * one, a supporter's comes from their account. An ApiError with status 403 until the player has
 * solved it.
 */
export async function fetchBreakdown(shareCode: string, signal?: AbortSignal, log?: CompareBody | null): Promise<PuzzleBreakdown> {
  const path = `/api/puzzles/${encodeURIComponent(shareCode)}/breakdown`;
  const token = await requireToken();
  return log
    ? request<PuzzleBreakdown>(path, { method: 'POST', body: log, token, signal }, BUSY)
    : request<PuzzleBreakdown>(path, { token, signal }, BUSY);
}

/** Records a combo lesson as finished. */
export async function completeCombo(strategy: string): Promise<void> {
  await request<void>(`/api/practice/combos/${encodeURIComponent(strategy)}`, { method: 'PUT', token: await requireToken() }, BUSY);
}

/** The player's current and best streak, as of their own local date. */
export async function fetchStreak(signal?: AbortSignal, now: Date = new Date()): Promise<Streak> {
  return request<Streak>(`/api/players/me/streak?today=${localDate(now)}`, { token: await requireToken(), signal }, BUSY);
}

/** Which puzzles the stats page counts: all, dailies only, or random ones only. */
export type StatsSource = 'all' | 'daily' | 'random';

/** One difficulty on the stats page, summed up in the browser (game/solveStats.ts). Times are ranked times, penalties included. */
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

/** A puzzle the player finished, a row of the stats page (pidoku-api's PlayerSolves.Solve). */
export interface StatsSolve {
  shareCode: string;
  difficulty: Difficulty;
  /** It is (or was) a date's daily. */
  daily: boolean;
  /** From the random pool, and never a daily. */
  random: boolean;
  /** Solved in a party race, on a clock that doesn't pause. */
  race: boolean;
  completedAt: string;
  /** The game's own timer, before penalties. */
  gameMs: number;
  mistakePenaltyMs: number;
  hintPenaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  autoNotes: boolean;
  /** How many digits the player had to write. */
  digits: number;
  /** Their first solve of the puzzle, which averages go by. Replays only count as time played. */
  counts: boolean;
}

/** Everything the stats page and the Lab work from (pidoku-api's PlayerSolves). */
export interface PlayerSolves {
  /** Gets the controls and the Lab. */
  supporter: boolean;
  currentStreak: number;
  bestStreak: number;
  /** Time on puzzles not finished, as last saved. */
  unfinishedMs: number;
  /** There are more solves than were sent; these are the latest. */
  truncated: boolean;
  /** Oldest first. */
  solves: StatsSolve[];
}

/** Every puzzle the signed-in player has finished. */
export async function fetchSolves(signal?: AbortSignal, now: Date = new Date()): Promise<PlayerSolves> {
  return request<PlayerSolves>(`/api/players/me/stats/solves?today=${localDate(now)}`, { token: await requireToken(), signal }, BUSY);
}

/** `[t, cell, digit, paceMs]`: a right digit, when it first went in, and the think it took (null when that isn't judged). */
export type DigitMove = [t: number, cell: number, digit: number, paceMs: number | null];

/** One of a supporter's kept solves, digit by digit (pidoku-api's PlayerDigits.Solve). */
export interface DigitSolve {
  difficulty: Difficulty;
  completedAt: string;
  size: number;
  /** It's known when they filled in notes across the board, so the paces leave that out. */
  notesKnown: boolean;
  /** Every cell they filled is in `moves`. */
  complete: boolean;
  moves: DigitMove[];
}

/** A supporter's kept solves, newest first, for the Lab. A 403 for anyone else. */
export async function fetchDigits(signal?: AbortSignal): Promise<{ solves: DigitSolve[] }> {
  return request<{ solves: DigitSolve[] }>('/api/players/me/stats/digits', { token: await requireToken(), signal }, BUSY);
}

/** A solve behind a pattern, to check it against (its breakdown is at `/p/{shareCode}/breakdown`). */
export interface PatternExample {
  shareCode: string;
  difficulty: Difficulty;
  completedAt: string;
}

/** What's known about one technique across a supporter's solves (pidoku-api's PlayerPatterns.Technique). */
export interface TechniquePattern {
  strategy: string;
  /** How often a digit of theirs needed it. */
  times: number;
  /** How many of those held them up, and how many they got past on their own; the rest are neither. */
  heldUp: number;
  own: number;
  /** In how many puzzles it came up. */
  puzzles: number;
  /** How often (0 to 1) techniques about as hard or harder held them up on puzzles like these; null for a win. */
  elsewhere: number | null;
  /** One or two solves in which it held them up, newest first; empty for a win. */
  examples: PatternExample[];
}

/** What a supporter's kept solves say about them, together (pidoku-api's PlayerPatterns). */
export interface PlayerPatterns {
  /** Solves read for this. */
  counted: number;
  /** Solves left out because it isn't known when the player filled in notes. */
  notesUnknown: number;
  /** The oldest solves, left out because time ran out. */
  unread: number;
  /** Some technique came up often enough to say anything; if not, both lists are empty because it's too early to tell. */
  enough: boolean;
  wins: TechniquePattern[];
  heldUpBy: TechniquePattern[];
}

/** The techniques that keep holding a supporter up, and those they get past on their own. A 403 for anyone else. */
export async function fetchPatterns(signal?: AbortSignal): Promise<PlayerPatterns> {
  return request<PlayerPatterns>('/api/players/me/patterns', { token: await requireToken(), signal }, BUSY);
}

/** The player's friends, each with their current streak as of the player's own date. */
export async function fetchFriends(signal?: AbortSignal, now: Date = new Date()): Promise<Friend[]> {
  return request<Friend[]>(`/api/friends?today=${localDate(now)}`, { token: await requireToken(), signal }, BUSY);
}

/** A player's stats (pidoku-api's PlayerProfile), from their first solve of each daily. */
export interface PlayerProfile {
  id: number;
  displayName: string | null;
  /** This is the signed-in player's own profile. */
  you: boolean;
  /** Who can see this profile. */
  visibility: ProfileVisibility;
  /** Who can see their puzzle history on it. */
  historyVisibility: ProfileVisibility;
  /** Whether this player may see that history (`fetchHistory`). */
  historyVisible: boolean;
  /** When you became friends (ISO timestamp); null if you aren't. */
  friendsSince: string | null;
  currentStreak: number;
  bestStreak: number;
  dailiesSolved: number;
  /** How many of those had no mistakes and no hints. */
  cleanSolves: number;
  /** Their fastest solve of each daily difficulty they've played, in ms with penalties included, easiest first. */
  bestTimes: Partial<Record<Difficulty, number>>;
  /** The last week of dailies, newest date first. `penaltyMs` is added for mistakes and hints. */
  recent: { date: string; difficulty: Difficulty; elapsedMs: number; penaltyMs: number; mistakes: number; hintsUsed: number; late: boolean }[];
  /** When they first supported Pidoku on Ko-fi (ISO timestamp); null if they don't have the badge. */
  supporterSince: string | null;
  /** The practice lessons they've finished, easiest technique first: badges on the profile. */
  lessons: { strategy: string; completedAt: string }[];
  /** The combo lessons (supporters only) they've finished, by technique, the same way. */
  combos: { strategy: string; completedAt: string }[];
}

/**
 * A player's profile (or the player's own), as of the player's own date.
 *
 * @throws ApiError 404 if there's no such player, or their profile isn't shown to this player
 */
export async function fetchProfile(playerId: number, signal?: AbortSignal, now: Date = new Date()): Promise<PlayerProfile> {
  return request<PlayerProfile>(`/api/players/${playerId}/profile?today=${localDate(now)}`, { token: await requireToken(), signal }, BUSY);
}

/** A first solve of a puzzle, as a player's history shows it (pidoku-api's PuzzleHistory.Solve). */
export interface HistorySolve {
  /** ISO timestamp. */
  completedAt: string;
  /** The game's time. */
  elapsedMs: number;
  /** Added for mistakes and hints; `elapsedMs` plus this is what leaderboards rank. */
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  autoNotesUsed: boolean;
  /** Sent late, so the time is partly what the player's device claimed. */
  late: boolean;
}

/** Someone else's first solve of a puzzle in a history: the player's own, or a friend's (pidoku-api's PuzzleHistory.OtherSolve). */
export interface OtherSolve {
  playerId: number;
  displayName: string | null;
  /** The signed-in player's own solve. */
  you: boolean;
  elapsedMs: number;
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  late: boolean;
}

/** One puzzle a player has solved (pidoku-api's PuzzleHistory.Entry). */
export interface HistoryEntry {
  puzzle: PuzzleDef;
  /** Their first solve: the one leaderboards rank. */
  solve: HistorySolve;
  /** The signed-in player's and their friends' first solves of it, fastest first; never the history's owner. */
  others: OtherSolve[];
}

/** One page of a player's puzzle history, newest solve first (pidoku-api's PuzzleHistory). */
export interface PuzzleHistory {
  entries: HistoryEntry[];
  /** There are older solves: ask again with `offset` moved past these. */
  hasMore: boolean;
}

/**
 * A page of the puzzles a player has solved (never unfinished ones), dailies and random ones,
 * newest first. `inCommon` keeps only those the signed-in player or a friend of theirs has solved too.
 *
 * @throws ApiError 404 if the profile or the history isn't shown to this player; 403 for someone
 *         else's when not signed in with Google
 */
export async function fetchHistory(playerId: number, { offset = 0, inCommon = false }: { offset?: number; inCommon?: boolean } = {}, signal?: AbortSignal): Promise<PuzzleHistory> {
  const query = [`offset=${offset}`, ...(inCommon ? ['inCommon=true'] : [])].join('&');
  const body = await request<{ entries: (Omit<HistoryEntry, 'puzzle'> & { puzzle: ApiPuzzle })[]; hasMore: boolean }>(
    `/api/players/${playerId}/history?${query}`,
    { token: await requireToken(), signal },
    BUSY,
  );
  return { entries: body.entries.map((e) => ({ ...e, puzzle: toPuzzleDef(e.puzzle) })), hasMore: body.hasMore };
}

/** A friend request, to or from the player (pidoku-api's FriendRequestService.Request). */
export interface FriendRequest {
  /** The other player. */
  playerId: number;
  displayName: string | null;
  /** How many friends the two have in common. */
  mutualFriends: number;
  /** When it was sent (ISO timestamp). */
  sentAt: string;
}

/** The requests waiting for the player, and theirs still waiting (pidoku-api's FriendRequestService.FriendRequests). */
export interface FriendRequests {
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

/** Someone the player may know: a friend of their friends (pidoku-api's FriendRequestService.Suggestion). */
export interface FriendSuggestion {
  playerId: number;
  displayName: string | null;
  mutualFriends: number;
  /** Up to two of the friends in common, for "Friends with Ada and Bob". */
  mutualNames: string[];
}

/** What sending a request did (pidoku-api's FriendRequestService.SentRequest). */
export interface SentRequest {
  /** `sent`: waiting for them. `friends`: you're friends, because they'd asked first or already were. */
  status: 'sent' | 'friends';
  friend: Friend;
}

/** The requests waiting for the player and the ones they sent. */
export async function fetchFriendRequests(signal?: AbortSignal): Promise<FriendRequests> {
  return request<FriendRequests>('/api/friends/requests', { token: await requireToken(), signal }, BUSY);
}

/**
 * How many friend requests are waiting for the player, for a badge. Never signs anyone in: 0 for
 * a browser with no account yet.
 */
export async function fetchIncomingRequestCount(signal?: AbortSignal): Promise<number> {
  const token = await existingIdToken();
  if (!token) return 0;
  return (await request<FriendRequests>('/api/friends/requests', { token, signal }, BUSY)).incoming.length;
}

/** Friends of the player's friends they may know, most friends in common first. */
export async function fetchFriendSuggestions(signal?: AbortSignal): Promise<FriendSuggestion[]> {
  return request<FriendSuggestion[]>('/api/friends/suggestions', { token: await requireToken(), signal }, BUSY);
}

/**
 * Asks a player, by id or by friend code, to be friends. Needs a Google sign-in.
 *
 * @throws ApiError with the server's reason (fit to show): 403 without Google, an unknown code, the player's own, too many today
 */
export async function sendFriendRequest(to: { playerId: number } | { friendCode: string }): Promise<SentRequest> {
  return request<SentRequest>('/api/friends/requests', { method: 'POST', body: to, token: await requireToken() }, BUSY);
}

/** Accepts the player's request: you're friends. Needs a Google sign-in. */
export async function acceptFriendRequest(playerId: number): Promise<Friend> {
  return request<Friend>(`/api/friends/requests/${playerId}/accept`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** Declines the player's request, or cancels the one sent to them. */
export async function removeFriendRequest(playerId: number): Promise<void> {
  await request<void>(`/api/friends/requests/${playerId}`, { method: 'DELETE', token: await requireToken() }, BUSY);
}

/** Removes a friend, for both players. */
export async function removeFriend(friendId: number): Promise<void> {
  await request<void>(`/api/friends/${friendId}`, { method: 'DELETE', token: await requireToken() }, BUSY);
}

/**
 * The fastest solves of one daily: overall, or only those with no mistakes. Sign-in is optional
 * for everyone's times (signed in, the player's own entry is marked), and needed for friends only.
 */
export async function fetchLeaderboard(date: string, difficulty: Difficulty, filter: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  return leaderboardAt(`/api/puzzles/daily/${encodeURIComponent(date)}/leaderboard`, [`difficulty=${encodeURIComponent(difficulty)}`], filter, signal);
}

/**
 * The fastest solves of any puzzle, by its share code: the board a challenge link shows. Ranked
 * and signed in like {@link fetchLeaderboard}.
 */
export async function fetchPuzzleLeaderboard(shareCode: string, filter: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  return leaderboardAt(`/api/puzzles/${encodeURIComponent(shareCode)}/leaderboard`, [], filter, signal);
}

async function leaderboardAt(path: string, params: string[], { friendsOnly, cleanOnly, autoNotes }: LeaderboardFilter, signal?: AbortSignal): Promise<Leaderboard> {
  const query = [...params, ...(friendsOnly ? ['friends=true'] : []), ...(cleanOnly ? ['clean=true'] : []), ...(autoNotes ? ['autoNotes=true'] : [])].join('&');
  const url = query ? `${path}?${query}` : path;
  if (friendsOnly) return request<Leaderboard>(url, { token: await requireToken(), signal }, BUSY);
  return withOptionalToken<Leaderboard>(url, await idToken(), signal, BUSY);
}

/**
 * A GET for which sign-in is optional: sent with `token` if there is one, and again without it if
 * the token is refused (401), so a sign-in problem still gets the answer everyone gets.
 */
async function withOptionalToken<T>(url: string, token: string | null, signal: AbortSignal | undefined, unavailableMessage: string): Promise<T> {
  try {
    return await request<T>(url, { token, signal }, unavailableMessage);
  } catch (e) {
    if (!(token && e instanceof ApiError && e.status === 401)) throw e;
    return request<T>(url, { signal }, unavailableMessage);
  }
}

async function requireToken(): Promise<string> {
  const token = await idToken();
  if (token === null) throw new ApiError("Couldn't sign you in, so this game isn't being recorded.", null);
  return token;
}

/** Converts an API puzzle into the game's PuzzleDef, named e.g. "Daily Hard" or "Hard". */
export function toPuzzleDef(puzzle: ApiPuzzle, name = `${puzzle.dailyDate ? 'Daily ' : ''}${capitalize(puzzle.difficulty)}`): PuzzleDef {
  const cells = puzzle.size * puzzle.size;
  if (puzzle.givens?.length !== cells || puzzle.solution?.length !== cells) {
    throw new ApiError('The server sent a puzzle in an unexpected format.', null);
  }
  return {
    // Share codes are unique and stable, so saved progress finds the puzzle again.
    id: `api-${puzzle.shareCode}`,
    apiId: puzzle.id,
    shareCode: puzzle.shareCode,
    dailyDate: puzzle.dailyDate ?? undefined,
    name,
    difficulty: capitalize(puzzle.difficulty),
    size: puzzle.size,
    givens: puzzle.givens,
    solution: puzzle.solution,
    score: puzzle.score,
    hardestStrategy: puzzle.hardestStrategy,
    dependency: puzzle.dependency,
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON. */
  body?: unknown;
  /** A Firebase ID token to sign the request with; left out, the request is anonymous. */
  token?: string | null;
  signal?: AbortSignal;
  /** Let the request outlive the page (it's being hidden or closed). */
  keepalive?: boolean;
}

/**
 * Calls the API and returns its JSON. Errors become ApiErrors: 503 (the generator job hasn't
 * produced the puzzle yet) gets `unavailableMessage`, other errors the problem detail's `detail`
 * if it has one.
 */
async function request<T>(url: string, { method = 'GET', body, token, signal, keepalive }: RequestOptions, unavailableMessage: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal, ...(keepalive ? { keepalive } : {}) });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(UNREACHABLE, null);
  }
  if (response.ok) {
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError('The server sent a response that isn’t valid JSON.', response.status);
    }
  }
  if (response.status === 503) throw new ApiError(unavailableMessage, 503);
  // 502/504 come from whatever sits in front of the API (Firebase Hosting, or Vite's dev proxy)
  // when the API is down or doesn't answer: to the player that's the same as no connection.
  if (response.status === 502 || response.status === 504) throw new ApiError(UNREACHABLE, response.status);
  // Other server errors are bugs; their details mean nothing to a player.
  if (response.status >= 500) throw new ApiError('Something went wrong on the Pidoku server. Try again in a moment.', response.status);
  const problem = await problemBody(response);
  const detail = typeof problem?.detail === 'string' ? problem.detail : null;
  throw new ApiError(detail ?? `The server returned an error (${response.status}).`, response.status, problem);
}

const BUSY = 'The Pidoku server is busy. Try again in a moment.';
const UNREACHABLE = "Couldn't reach the Pidoku server. Check your connection and try again.";

/** An RFC 9457 problem details body, if the response has one. */
async function problemBody(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // Not JSON (e.g. an HTML error page from a proxy).
  }
  return null;
}

// --- Parties ------------------------------------------------------------------------------------

/** How a party plays: each on their own board, fastest wins, or everyone on shared boards. */
export type PartyMode = 'race' | 'coop';
export type PartyStatus = 'lobby' | 'running' | 'finished' | 'cancelled';

/** How many more parties the player may host this week (pidoku-api's PartyResponses.Allowance). */
export interface PartyAllowance {
  freeParties: number;
  /** Null for supporters, who have no limit. */
  partiesLeft: number | null;
  /** When another frees up, once none are left (ISO timestamp). */
  nextPartyAt: string | null;
  /** Signed in with Google, which hosting needs. */
  google: boolean;
}

/** One puzzle of a member's race (pidoku-api's PartyResponses.Split). */
export interface PartySplit {
  position: number;
  elapsedMs: number;
  penaltyMs: number;
}

/** Someone in a party, as the player sees them (pidoku-api's PartyResponses.Member). */
export interface PartyMember {
  displayName: string | null;
  /** For their profile, if the player may open it. */
  profileId: number | null;
  /** For a friend request, if the player may send one. */
  playerId: number | null;
  friend: boolean;
  you: boolean;
  host: boolean;
  /** Puzzles solved (race). */
  solved: number;
  /** How much of the puzzle they're on is filled in correctly; null before the start. */
  filledPercent: number | null;
  /** Hasn't reported for a while during the race. */
  away: boolean;
  /** Gave up partway. */
  left: boolean;
  /** 1 for the fastest finisher; null until they finish. */
  rank: number | null;
  finishedAt: string | null;
  /** Start to last solve plus penalties; null until they finish. */
  totalMs: number | null;
  penaltyMs: number;
  mistakes: number;
  hintsUsed: number;
  splits: PartySplit[];
  /** Correct digits placed on the shared boards (co-op); null in a race. */
  placed: number | null;
}

/** A co-op party's shared board (pidoku-api's PartyResponses.CoopBoard). */
export interface CoopBoard {
  position: number;
  /** Everyone's correct digits so far, givens included; 0 for empty. */
  values: number[];
  /** Goes up with every digit placed. */
  version: number;
  completedAt: string | null;
  /** The team's notes when the party shares them (bit d: digit d pencilled in); null otherwise. */
  notes: number[] | null;
  /** Goes up with every change to the shared notes. */
  notesVersion: number;
}

/** A change to one cell's shared notes (pidoku-api's PartyController.NoteChange): digits added and removed, as bitmasks. */
export interface NoteChange {
  cell: number;
  add: number;
  remove: number;
}

/** A party as the player sees it (pidoku-api's PartyResponses.PartyState). */
export interface PartyState {
  code: string;
  mode: PartyMode;
  status: PartyStatus;
  /** The player is in it. */
  member: boolean;
  /** The player is its host. */
  host: boolean;
  difficulties: Difficulty[];
  /** Its puzzles' share codes, once it's finished. */
  shareCodes: string[];
  createdAt: string;
  lobbyExpiresAt: string | null;
  /** When the boards show; null until the host starts. */
  startsAt: string | null;
  finishedAt: string | null;
  /** The server's clock, to count down to `startsAt` with. */
  serverTime: string;
  /** How long to wait before polling again; null once nothing will change. */
  pollAfterMs: number | null;
  maxMembers: number;
  members: PartyMember[];
  /** Co-op: the board being played. */
  board: CoopBoard | null;
  /** Co-op: the team's time with penalties, once every board is filled. */
  teamMs: number | null;
  /** A finished party's rematch, while it's open or running. */
  rematchCode: string | null;
  /** Co-op: the team shares one set of notes. */
  sharedNotes: boolean;
}

/** One of a race's puzzles, with the player's attempt at it (pidoku-api's PartyResponses.PartyPuzzle). */
export interface RacePuzzle {
  position: number;
  count: number;
  /** No share code until the party's finished. */
  puzzle: Omit<ApiPuzzle, 'shareCode'> & { shareCode: string | null };
  attempt: Attempt;
}

/** One of a co-op party's puzzles with its shared board (pidoku-api's PartyResponses.CoopPuzzle). */
export interface CoopPuzzle {
  position: number;
  count: number;
  puzzle: Omit<ApiPuzzle, 'shareCode'> & { shareCode: string | null };
  board: CoopBoard;
  /** When it opened (ISO timestamp). */
  startedAt: string;
}

/** What placing a digit on a shared board did (pidoku-api's PartyResponses.MoveResult). */
export interface CoopMoveResult {
  correct: boolean;
  board: CoopBoard;
  /** The player's wrong digits in this party so far. */
  mistakes: number;
}

/** How many more parties the player may host this week. */
export async function fetchPartyAllowance(signal?: AbortSignal): Promise<PartyAllowance> {
  return request<PartyAllowance>('/api/parties/allowance', { token: await requireToken(), signal }, BUSY);
}

/**
 * Opens a party with the player as host.
 *
 * @throws ApiError 403 without a Google sign-in, 429 (with `nextPartyAt`) once this week's are used
 */
export async function createParty(mode: PartyMode, difficulties: Difficulty[], sharedNotes = false): Promise<PartyState> {
  return request<PartyState>('/api/parties', { method: 'POST', body: { mode, difficulties, sharedNotes }, token: await requireToken() }, BUSY);
}

/**
 * Changes a lobby's mode and puzzles (host only).
 *
 * @throws ApiError 409 once it has started or closed
 */
export async function updatePartySettings(code: string, mode: PartyMode, difficulties: Difficulty[], sharedNotes = false): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}/settings`, { method: 'PUT', body: { mode, difficulties, sharedNotes }, token: await requireToken() }, BUSY);
}

/**
 * Opens a rematch of a finished party (host only), or answers with the one already open.
 *
 * @throws ApiError 429 (with `nextPartyAt`) once the host's parties for the week are used
 */
export async function startRematch(code: string): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}/rematch`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** The party as the player sees it. */
export async function fetchParty(code: string, signal?: AbortSignal): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}`, { token: await requireToken(), signal }, BUSY);
}

/** Joins a party's lobby. */
export async function joinParty(code: string): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}/join`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** Leaves a party: once it's started, that's giving up. */
export async function leaveParty(code: string): Promise<void> {
  await request<void>(`/api/parties/${encodeURIComponent(code)}/leave`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** Starts the party (host only). */
export async function startParty(code: string): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}/start`, { method: 'POST', token: await requireToken() }, BUSY);
}

/** One of a race's puzzles. @throws ApiError 425 (with `startsAt`) before the start */
export async function fetchRacePuzzle(code: string, position: number, signal?: AbortSignal): Promise<RacePuzzle> {
  return request<RacePuzzle>(`/api/parties/${encodeURIComponent(code)}/puzzles/${position}`, { token: await requireToken(), signal }, BUSY);
}

/** Reports how far the player has got in the race, answered with the party: a racer polls with this. */
export async function reportRaceProgress(code: string, position: number, filled: number, signal?: AbortSignal): Promise<PartyState> {
  return request<PartyState>(`/api/parties/${encodeURIComponent(code)}/progress`, { method: 'PUT', body: { position, filled }, token: await requireToken(), signal }, BUSY);
}

/** One of a co-op party's puzzles with its shared board. */
export async function fetchCoopPuzzle(code: string, position: number, signal?: AbortSignal): Promise<CoopPuzzle> {
  return request<CoopPuzzle>(`/api/parties/${encodeURIComponent(code)}/boards/${position}`, { token: await requireToken(), signal }, BUSY);
}

/** Places a digit on a co-op party's shared board. */
export async function placeCoopDigit(code: string, position: number, cell: number, digit: number): Promise<CoopMoveResult> {
  return request<CoopMoveResult>(`/api/parties/${encodeURIComponent(code)}/boards/${position}/moves`, { method: 'POST', body: { cell, digit }, token: await requireToken() }, BUSY);
}

/** Changes a co-op board's shared notes, answered with the board as it is now. */
export async function updateCoopNotes(code: string, position: number, changes: NoteChange[]): Promise<CoopBoard> {
  return request<CoopBoard>(`/api/parties/${encodeURIComponent(code)}/boards/${position}/notes`, { method: 'POST', body: { changes }, token: await requireToken() }, BUSY);
}

/** A party puzzle as the game plays it: kept in this browser under the party, not its share code (game/party.ts partyPuzzleId). */
export function partyPuzzleDef(code: string, position: number, puzzle: RacePuzzle['puzzle']): PuzzleDef {
  return { ...toPuzzleDef({ ...puzzle, shareCode: '' }, `Puzzle ${position}`), id: `party-${code}-${position}`, shareCode: undefined };
}
