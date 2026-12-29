import { ApiError, requestAsPlayer } from '../api/http';
import type { ExplainedMove } from '../game/hints';
import type { UnitRef } from '../game/rules';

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

export async function fetchPractice(signal?: AbortSignal): Promise<Practice> {
  return requestAsPlayer<Practice>('/api/practice', { signal });
}

/** Records a technique's lesson as finished. */
export async function completeLesson(strategy: string): Promise<void> {
  await requestAsPlayer<void>(`/api/practice/lessons/${encodeURIComponent(strategy)}`, { method: 'PUT' });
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

/**
 * A drill of the technique: the player's unfinished one, or a new one.
 *
 * @throws DrillLimitError when they're out of free drills; ApiError 404 if there are none of the technique yet
 */
export async function startDrill(strategy: string): Promise<ApiDrill> {
  try {
    return await requestAsPlayer<ApiDrill>('/api/practice/drills', { method: 'POST', body: { strategy } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 429 && e.problem?.nextDrillAt !== undefined) throw new DrillLimitError(e);
    throw e;
  }
}

/** Grades an answer: a digit for a cell, or candidates removed. */
export async function answerDrill(attemptId: number, answer: { cell: number; digit: number } | { eliminations: { cell: number; digit: number }[] }): Promise<DrillResult> {
  return requestAsPlayer<DrillResult>(`/api/practice/drills/${attemptId}/answer`, { method: 'POST', body: answer });
}

/**
 * Hint `level` (1 or 2) on a drill: the server records it (a drill solved after a hint isn't first
 * try) and sends the move, which the app reveals a level at a time.
 */
export async function hintDrill(attemptId: number, level: number): Promise<{ hintsUsed: number; explanation: ExplainedMove }> {
  return requestAsPlayer(`/api/practice/drills/${attemptId}/hint`, { method: 'POST', body: { level } });
}

/** Gives up on a drill and gets the move to learn from. */
export async function revealDrill(attemptId: number): Promise<DrillResult> {
  return requestAsPlayer<DrillResult>(`/api/practice/drills/${attemptId}/reveal`, { method: 'POST' });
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

/** A combo lesson, for a supporter. An ApiError with status 403 for anyone else. */
export async function fetchCombo(strategy: string, signal?: AbortSignal): Promise<ApiComboLesson> {
  return requestAsPlayer<ApiComboLesson>(`/api/practice/combos/${encodeURIComponent(strategy)}`, { signal });
}

/** Records a combo lesson as finished. */
export async function completeCombo(strategy: string): Promise<void> {
  await requestAsPlayer<void>(`/api/practice/combos/${encodeURIComponent(strategy)}`, { method: 'PUT' });
}
