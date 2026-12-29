import { describe, expect, it } from 'vitest';
import { boardAt, nearestVisible, solverStepFor, summaryLine, valuesAt, visibleSteps } from './steps';
import { breakdown, givens, notes, steps } from './testBreakdown';

describe('valuesAt', () => {
  it('places the digits of the steps before the one shown', () => {
    expect(valuesAt(givens, steps, 0)).toEqual(givens);
    const before = valuesAt(givens, steps, 3);
    expect(before.slice(0, 4)).toEqual([3, 1, 0, 0]);
    expect(valuesAt(givens, steps, steps.length).slice(0, 4)).toEqual([3, 1, 4, 1]);
  });
});

describe('visibleSteps', () => {
  it('keeps the key steps, or every one', () => {
    expect(visibleSteps(steps, false)).toEqual([2, 3]);
    expect(visibleSteps(steps, true)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('nearestVisible', () => {
  it('stays put when it can, else goes back to the step before', () => {
    expect(nearestVisible([2, 3], 3)).toBe(3);
    expect(nearestVisible([2, 3], 4)).toBe(3);
    expect(nearestVisible([2, 3], 0)).toBe(2);
    expect(nearestVisible([], 4)).toBe(0);
  });
});

describe('boardAt', () => {
  it('keeps the puzzle givens as givens and shows the notes a step needs', () => {
    const game = boardAt(breakdown, 2);
    expect(game.puzzle.givens).toEqual(givens);
    expect(game.values.slice(0, 2)).toEqual([3, 1]);
    expect(game.notes).toEqual(notes);
    expect(boardAt(breakdown, 0).notes.every((n) => n === 0)).toBe(true);
  });
});

describe('summaryLine', () => {
  it('names the techniques past the singles and the tight spots', () => {
    expect(summaryLine(breakdown)).toBe('Beyond singles: X-Wing.');
    expect(summaryLine({ ...breakdown, bottlenecks: 1 })).toBe('Beyond singles: X-Wing. 1 tight spot, where at most two cells could be filled.');
    expect(
      summaryLine({
        techniques: [
          { strategy: 'NAKED_PAIR', tier: 'EASY', count: 2 },
          { strategy: 'INTERSECTION_REMOVAL', tier: 'EASY', count: 1 },
          { strategy: 'X_WING', tier: 'HARD', count: 1 },
        ],
        bottlenecks: 3,
      }),
    ).toMatch(/^Beyond singles: Naked pair ×2, .+ and X-Wing\. 3 tight spots/);
  });

  it('counts a twin split past the singles, though it places digits', () => {
    expect(summaryLine({ techniques: [{ strategy: 'NAKED_SINGLE', tier: 'BEGINNER', count: 9 }, { strategy: 'TWIN_SPLIT', tier: 'EASY', count: 1 }], bottlenecks: 0 })).toBe(
      'Beyond singles: Twin split.',
    );
  });

  it('says so when singles were enough', () => {
    expect(summaryLine({ techniques: [{ strategy: 'NAKED_SINGLE', tier: 'BEGINNER', count: 50 }], bottlenecks: 0 })).toBe('Singles all the way.');
  });
});

describe('solverStepFor', () => {
  it("finds the solver's step that placed a digit", () => {
    expect(solverStepFor(steps, 2, 4)).toBe(3);
    expect(solverStepFor(steps, 2, 5)).toBeNull();
    expect(solverStepFor(null, 2, 4)).toBeNull();
  });
});
