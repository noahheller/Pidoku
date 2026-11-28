import type { ExplainedMove } from '../api/client';
import type { BoardHighlight } from '../components/Board';
import { cellsOfUnits } from '../game/hints';
import type { DrillBoardDef, DrillMove } from '../game/practice';
import { rulesFor } from '../game/rules';
import file from './lessons.json';

/**
 * The practice lessons: for each technique, a worked example and three boards to try, all moments
 * from real puzzles' solves with the solver's notes. Written by the engine
 * (`./gradlew :pidoku-engine:exportLessons`, LessonExport), with every move the technique makes on
 * each board, so lessons are graded here and work offline. Free for everyone.
 */

/** A lesson board, with what's needed to check an answer and to show the move. */
export interface LessonBoard extends DrillBoardDef {
  solution: number[];
  /** Every move the technique makes on the board. */
  moves: DrillMove[];
  /** The move to show: the one the solver would make. */
  step: ExplainedMove;
}

export interface Lesson {
  strategy: string;
  /** The engine's tier: BEGINNER, EASY, MEDIUM, HARD or EXPERT. */
  tier: string;
  example: LessonBoard;
  practice: LessonBoard[];
}

type FileBoard = (typeof file.lessons)[number]['example'];

function board(b: FileBoard): LessonBoard {
  return {
    size: file.size,
    board: b.board,
    notes: b.notes,
    solution: b.solution,
    moves: b.moves as DrillMove[],
    step: { ...b.step, digit: b.step.cell === null ? null : b.step.digit, units: b.step.units as ExplainedMove['units'] },
  };
}

/** Cheapest technique first, as the engine orders them. */
export const LESSONS: Lesson[] = file.lessons.map((l) => ({ strategy: l.strategy, tier: l.tier, example: board(l.example), practice: l.practice.map(board) }));

export function lessonFor(strategy: string): Lesson | null {
  return LESSONS.find((l) => l.strategy === strategy) ?? null;
}

/** The tiers in order, with how they're shown. */
export const TIERS: { id: string; label: string }[] = [
  { id: 'BEGINNER', label: 'Beginner' },
  { id: 'EASY', label: 'Easy' },
  { id: 'MEDIUM', label: 'Medium' },
  { id: 'HARD', label: 'Hard' },
  { id: 'EXPERT', label: 'Expert' },
];

/** What the board points at for a move: its units, its pattern, and the cell it fills or the cells it clears. */
export function moveHighlight(size: number, move: ExplainedMove): BoardHighlight {
  return {
    area: cellsOfUnits(rulesFor(size), move.units),
    pattern: move.pattern,
    blockers: move.blockers,
    target: move.cell,
    cleared: [...new Set(move.eliminations.map((e) => e.cell))],
  };
}

/** The notes once a move's eliminations are made. */
export function notesAfter(notes: readonly number[], move: ExplainedMove): number[] {
  const after = [...notes];
  for (const { cell, digit } of move.eliminations) after[cell] &= ~(1 << digit);
  return after;
}
