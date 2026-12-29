import type { BreakdownStep, PuzzleBreakdown, YourMove } from './api';

/** For tests about a breakdown: the solver's steps through a made-up puzzle, and a player's moves on it. */

/** A step that places a digit. */
export function placement(cell: number, digit: number, key = false): BreakdownStep {
  return { strategy: 'HIDDEN_SINGLE_BOX', units: [{ type: 'box', index: 0 }], pattern: [cell], blockers: [], cell, digit, eliminations: [], text: '', key, options: 3, notes: null };
}

/** A step that rules out candidates, an X-Wing's. */
export function elimination(notes: number[]): BreakdownStep {
  return {
    strategy: 'X_WING',
    units: [{ type: 'row', index: 0 }],
    pattern: [0, 1],
    blockers: [],
    cell: null,
    digit: null,
    eliminations: [{ cell: 9, digit: 4 }, { cell: 9, digit: 6 }, { cell: 10, digit: 4 }],
    text: '',
    key: true,
    options: 0,
    notes,
  };
}

export const givens = Array<number>(81).fill(0);
export const notes = Array<number>(81).fill(1 << 4);
/** Two digits, an elimination, then two more. */
export const steps = [placement(0, 3), placement(1, 1), elimination(notes), placement(2, 4, true), placement(3, 1)];
export const breakdown: PuzzleBreakdown = {
  shareCode: 'ABCDEFGH',
  difficulty: 'HARD',
  size: 9,
  givens,
  hardestStrategy: 'X_WING',
  stepCount: steps.length,
  bottlenecks: 0,
  techniques: [{ strategy: 'HIDDEN_SINGLE_BOX', tier: 'BEGINNER', count: 4 }, { strategy: 'X_WING', tier: 'HARD', count: 1 }],
  hardestStep: 2,
  supporter: true,
  steps,
  yours: null,
};

type Removed = YourMove['removed'];

/** Why a wrong digit was wrong: the unit already had it, or nothing on the board ruled it out. */
export const slip = (type: 'row' | 'column' | 'box', index: number): YourMove['mistake'] => ({ why: 'slip', clash: { type, index }, againstNotes: false });
export const guess: YourMove['mistake'] = { why: 'guess', clash: null, againstNotes: false };

/** A move `t` ms into the solve, after thinking for `thinkMs`: a digit (0 to erase) and what the board needed for it. */
export function mv(t: number, cell: number, digit: number, strategy: string | null, thinkMs: number, { correct = true, direct = true, placedBy = null as string | null, found = [] as string[], removed = null as Removed | null, hintSteps = 0, check = null as YourMove['check'], mistake = null as YourMove['mistake'] } = {}): YourMove {
  return { t, cell, digit, correct, strategy, direct, thinkMs, placedBy: placedBy ?? (correct && direct ? strategy : null), found, removed: removed ?? found.map(() => []), hintSteps, check, mistake };
}

/** A solve: a digit, a wrong one that's erased, the right one after a long think, and another. */
export const moves = [
  mv(5_000, 1, 1, 'HIDDEN_SINGLE_BOX', 5_000),
  mv(65_000, 2, 9, 'NAKED_PAIR', 60_000, { correct: false }),
  mv(70_000, 2, 0, null, 5_000),
  mv(190_000, 2, 4, 'X_WING', 120_000, { direct: false }),
  mv(200_000, 3, 5, 'HIDDEN_SINGLE_BOX', 10_000),
];
