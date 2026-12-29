import type { Rules, UnitRef } from './rules';
import { strategyInfo } from './strategies';

/**
 * Hints (milestone 6): the server's next move for the board, a step at a time. These work out what
 * the board shows and what the panel says for each step.
 */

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

/**
 * Cells to point the player at, for the tutorial (and hints): what "Explain a move" says to look
 * at. All are row-major cell indices.
 */
export interface BoardHighlight {
  /** The rows, columns and boxes the reasoning is about: shaded lightly. */
  area: number[];
  /** The cells that make the pattern: shaded strongly. */
  pattern: number[];
  /** Filled cells that rule the digit out elsewhere: ringed. */
  blockers: number[];
  /** The cell to fill in, if any: ringed and shaded. */
  target: number | null;
  /** Cells a move takes candidates out of (practice drills): ringed with a dashed line. */
  cleared?: number[];
}

/** Every cell of the given rows, columns and boxes (row-major indices). */
export function cellsOfUnits(rules: Rules, units: readonly UnitRef[]): number[] {
  const cells = new Set<number>();
  for (const unit of units) {
    const offset = unit.type === 'row' ? 0 : unit.type === 'column' ? rules.size : 2 * rules.size;
    for (const i of rules.units[offset + unit.index]) cells.add(i);
  }
  return [...cells];
}

/**
 * The player has acted on the hint: since it was given (`before`), a correct digit has gone into
 * one of the cells it points at. Any cell of its rows, columns or boxes counts, not just the one the
 * solver had in mind. Until then the hint stays up, so a wrong guess doesn't lose it.
 */
export function hintUsed(rules: Rules, hint: Hint, before: readonly number[], values: readonly number[], solution: readonly number[]): boolean {
  return cellsOfUnits(rules, hint.units).some((i) => before[i] === 0 && values[i] !== 0 && values[i] === solution[i]);
}

/** What the board points at: the units, then the pattern and blockers, then the cell to fill. */
export function hintHighlight(rules: Rules, hint: Hint): BoardHighlight {
  return {
    area: cellsOfUnits(rules, hint.units),
    pattern: hint.step >= 2 ? (hint.pattern ?? []) : [],
    blockers: hint.step >= 2 ? (hint.blockers ?? []) : [],
    target: hint.step >= 3 ? (hint.cell ?? null) : null,
  };
}

/** "Look at row 4.", "Look at rows 2 and 7.", "Look at row 3 and box 5." Rows, columns and boxes count from 1. */
export function whereToLook(units: readonly UnitRef[]): string {
  const order: UnitRef['type'][] = ['row', 'column', 'box'];
  const phrases = order.flatMap((type) => {
    const numbers = units.filter((u) => u.type === type).map((u) => u.index + 1);
    if (numbers.length === 0) return [];
    return [`${type}${numbers.length > 1 ? (type === 'box' ? 'es' : 's') : ''} ${joinAnd(numbers.map(String))}`];
  });
  return phrases.length === 0 ? 'Look at the highlighted cells.' : `Look at ${joinAnd(phrases)}.`;
}

/** What the hint panel shows for a step. */
export interface HintText {
  /** The sentence: where to look, what to look for, or the full explanation. */
  text: string;
  /** The technique's name, shown beside the sentence from step 2. */
  name: string | null;
  /** The longer description behind "What's this?", from step 2. */
  explanation: string | null;
}

export function hintText(hint: Hint): HintText {
  const info = hint.step >= 2 ? strategyInfo(hint.strategy ?? null) : null;
  if (hint.step === 1) return { text: whereToLook(hint.units), name: null, explanation: null };
  if (hint.step === 2) {
    return { text: info?.lookFor || whereToLook(hint.units), name: info?.name ?? null, explanation: info?.explanation || null };
  }
  return { text: hint.text ?? whereToLook(hint.units), name: info?.name ?? null, explanation: info?.explanation || null };
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
