import type { ExplainedMove } from '../game/hints';
import type { ApiComboLesson, ApiComboStage } from './api';
import type { LessonBoard } from './lessons';
import { gradeLocally, type DrillAnswer, type DrillMove, type Verdict } from './practice';

/**
 * Combo lessons, a thank-you for supporters: an elimination technique, then the single it leaves,
 * the way they come up in a real solve. Written by the engine (LessonExport.COMBOS) like the free
 * lessons, but served by the API to supporters rather than bundled. Graded here, like lessons.
 */

/** A stage of a combo board: a lesson board, played as `strategy`. */
export interface ComboStage extends LessonBoard {
  strategy: string;
  /** Each move's own explanation, where it has one (the singles the technique left). */
  explained: (ExplainedMove | null)[];
}

/** The technique on the solver's notes, then the same board without its candidates and a single to find. */
export interface ComboBoard {
  first: ComboStage;
  then: ComboStage;
}

export interface ComboLesson {
  strategy: string;
  tier: string;
  example: ComboBoard;
  practice: ComboBoard[];
}

function stage(size: number, s: ApiComboStage): ComboStage {
  return {
    size,
    strategy: s.strategy,
    board: s.board,
    notes: s.notes,
    solution: s.solution,
    moves: s.moves.map((m) => ('eliminations' in m ? { eliminations: m.eliminations } : { cell: m.cell, digit: m.digit })) as DrillMove[],
    explained: s.moves.map((m) => ('step' in m && m.step ? m.step : null)),
    step: s.step,
  };
}

export function comboLesson(api: ApiComboLesson): ComboLesson {
  const board = (b: ApiComboLesson['example']): ComboBoard => ({ first: stage(api.size, b.first), then: stage(api.size, b.then) });
  return { strategy: api.strategy, tier: api.tier, example: board(api.example), practice: api.practice.map(board) };
}

/**
 * Checks an answer on a stage. A correct one comes with its own explanation when it has one (the
 * single the player found, which may not be the solver's), else the stage's move.
 */
export function gradeStage(stage: ComboStage) {
  return async (answer: DrillAnswer): Promise<{ verdict: Verdict; move?: ExplainedMove }> => {
    const verdict = gradeLocally(stage.moves, stage.solution, answer);
    if (verdict !== 'CORRECT') return { verdict };
    const found = answer.kind === 'place' ? stage.moves.findIndex((m) => m.cell === answer.cell && m.digit === answer.digit) : -1;
    return { verdict, move: (found >= 0 ? stage.explained[found] : null) ?? stage.step };
  };
}
