import { newGame, type GameState } from '../game/game';
import { EMPTY } from '../game/rules';
import type { BreakdownStep, PuzzleBreakdown } from './api';
import { list, techniqueLabel } from './wording';

/**
 * The solver's side of a breakdown (`GET /api/puzzles/{shareCode}/breakdown`): the route the engine's
 * human solver takes through a puzzle the player has solved, a step at a time. The summary is for
 * everyone who solved it; stepping through it is a thank-you for supporters.
 */

/** The board just before step `index`: the givens with every digit placed by the steps before it. */
export function valuesAt(givens: readonly number[], steps: readonly BreakdownStep[], index: number): number[] {
  const values = [...givens];
  for (let i = 0; i < index && i < steps.length; i++) {
    const { cell, digit } = steps[i];
    if (cell !== null && digit !== null) values[cell] = digit;
  }
  return values;
}

/** The steps to stop at, by index: the key ones, or with `all` every one. */
export function visibleSteps(steps: readonly BreakdownStep[], all: boolean): number[] {
  const indices: number[] = [];
  steps.forEach((step, i) => {
    if (all || step.key) indices.push(i);
  });
  return indices;
}

/** Where to be after switching between key and every step: `index` if it's shown, else the shown step before it (or the first). */
export function nearestVisible(visible: readonly number[], index: number): number {
  let best = visible[0] ?? 0;
  for (const i of visible) {
    if (i > index) break;
    best = i;
  }
  return best;
}

/** The puzzle as a game nobody has played yet. With its solution, wrong digits show red. */
export function emptyBoard(breakdown: PuzzleBreakdown, solution: number[] | null = null): GameState {
  return newGame({
    id: `breakdown:${breakdown.shareCode}`,
    name: 'Breakdown',
    difficulty: null,
    size: breakdown.size,
    givens: breakdown.givens,
    solution,
    score: null,
    hardestStrategy: null,
  });
}

/** The board as it was before a step: the puzzle's givens as givens, the solver's digits as written, and the solver's notes when the step needs them. */
export function boardAt(breakdown: PuzzleBreakdown, index: number): GameState {
  const steps = breakdown.steps ?? [];
  const game = emptyBoard(breakdown);
  const notes = steps[index]?.notes;
  return { ...game, values: valuesAt(breakdown.givens, steps, index), notes: notes ? [...notes] : game.notes };
}

/** The solution, from the solver's steps (a supporter's), or null without them or if they don't fill the board. */
export function solutionOf(breakdown: Pick<PuzzleBreakdown, 'givens' | 'steps'>): number[] | null {
  if (!breakdown.steps) return null;
  const values = valuesAt(breakdown.givens, breakdown.steps, breakdown.steps.length);
  return values.includes(EMPTY) ? null : values;
}

/** The solver's step that placed `digit` in `cell`, or null if none did (a given, or no steps). */
export function solverStepFor(steps: readonly BreakdownStep[] | null, cell: number, digit: number): number | null {
  const i = steps ? steps.findIndex((s) => s.cell === cell && s.digit === digit) : -1;
  return i < 0 ? null : i;
}

/**
 * One line on what made the puzzle hard, from the summary alone (no cells, nothing that gives a
 * move away): the techniques past the singles it needed, and its tight spots.
 */
export function summaryLine(breakdown: Pick<PuzzleBreakdown, 'techniques' | 'bottlenecks'>): string {
  // The singles are the Beginner tier; a twin split places digits too, but it isn't one.
  const beyond = breakdown.techniques.filter((t) => t.tier !== 'BEGINNER');
  const needed = beyond.length === 0 ? 'Singles all the way.' : `Beyond singles: ${list(beyond.map((t) => techniqueLabel(t.strategy, t.count)))}.`;
  const tight = breakdown.bottlenecks;
  if (tight === 0) return needed;
  return `${needed} ${tight} tight spot${tight === 1 ? '' : 's'}, where at most two cells could be filled.`;
}
