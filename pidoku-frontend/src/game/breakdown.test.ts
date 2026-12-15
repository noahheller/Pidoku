import { describe, expect, it } from 'vitest';
import type { BreakdownStep, PuzzleBreakdown, YourMove } from '../api/client';
import { aTechnique, boardAt, compareTechniques, tipText, yourTechniqueCounts, logBody, longestThinks, mistakesOf, moveCaption, nearestVisible, replayBoard, stepHighlight, summaryLine, teaserLine, techniqueLabel, thinkByTechnique, valuesAt, visibleSteps } from './breakdown';
import { DIGIT, NOTES, type LogEvent } from './moveLog';

function placement(cell: number, digit: number, key = false): BreakdownStep {
  return { strategy: 'HIDDEN_SINGLE_BOX', units: [{ type: 'box', index: 0 }], pattern: [cell], blockers: [], cell, digit, eliminations: [], text: '', key, options: 3, notes: null };
}

function elimination(notes: number[]): BreakdownStep {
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

const givens = Array<number>(81).fill(0);
const notes = Array<number>(81).fill(1 << 4);
const steps = [placement(0, 3), placement(1, 1), elimination(notes), placement(2, 4, true), placement(3, 1)];
const breakdown: PuzzleBreakdown = {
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

describe('stepHighlight', () => {
  it('shades the units and rings the cells an elimination clears, once each', () => {
    const highlight = stepHighlight(9, steps[2]);
    expect(highlight.area).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(highlight.target).toBeNull();
    expect(highlight.cleared).toEqual([9, 10]);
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

describe('techniqueLabel', () => {
  it('adds a count only past one', () => {
    expect(techniqueLabel('X_WING', 1)).toBe('X-Wing');
    expect(techniqueLabel('X_WING', 3)).toBe('X-Wing ×3');
  });
});

function mv(t: number, cell: number, digit: number, strategy: string | null, thinkMs: number, { correct = true, direct = true, placedBy = null as string | null, found = [] as string[] } = {}): YourMove {
  return { t, cell, digit, correct, strategy, direct, thinkMs, placedBy: placedBy ?? (correct && direct ? strategy : null), found };
}

const moves = [
  mv(5_000, 1, 1, 'HIDDEN_SINGLE_BOX', 5_000),
  mv(65_000, 2, 9, 'NAKED_PAIR', 60_000, { correct: false }),
  mv(70_000, 2, 0, null, 5_000),
  mv(190_000, 2, 4, 'X_WING', 120_000, { direct: false }),
  mv(200_000, 3, 5, 'HIDDEN_SINGLE_BOX', 10_000),
];

describe('your solve', () => {
  it('names a technique with its article', () => {
    expect(aTechnique('NAKED_PAIR')).toBe('a naked pair');
    expect(aTechnique('X_WING')).toBe('an X-Wing');
    expect(aTechnique('INTERSECTION_REMOVAL')).toBe('an intersection removal');
  });

  it('says what the longest think needed', () => {
    expect(teaserLine({ t: 190_000, thinkMs: 130_000, cell: 2, strategy: 'X_WING', direct: false })).toBe(
      'Longest time spent thinking: 2:10, before a digit that needed an X-Wing first.',
    );
    expect(teaserLine({ t: 5_000, thinkMs: 5_000, cell: 1, strategy: 'HIDDEN_SINGLE_BOX', direct: true })).toMatch(/needed a hidden single/i);
    expect(teaserLine({ t: 5_000, thinkMs: 5_000, cell: 1, strategy: null, direct: true })).toBe('Longest time spent thinking: 0:05.');
  });

  it('adds up the time by what each correct digit needed', () => {
    expect(thinkByTechnique(moves)).toEqual([
      { strategy: 'X_WING', count: 1, thinkMs: 120_000 },
      { strategy: 'HIDDEN_SINGLE_BOX', count: 2, thinkMs: 15_000 },
    ]);
  });

  it('picks the longest thinks over correct digits and the wrong digits', () => {
    expect(longestThinks(moves, 2).map((m) => m.cell)).toEqual([2, 3]);
    expect(mistakesOf(moves)).toEqual([moves[1]]);
  });

  it('describes a move for the replay', () => {
    expect(moveCaption(9, moves[3])).toBe('You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first.');
    expect(moveCaption(9, moves[1])).toContain('not this cell\'s digit. What the board needed then was a naked pair.');
    expect(moveCaption(9, moves[2])).toBe('You erased row 1, column 3.');
  });

  it('replays the board before a move, with the notes when the log has them', () => {
    const events: LogEvent[] = [
      [1_000, 5, NOTES, 0b110],
      [5_000, 1, DIGIT, 1],
      [65_000, 2, DIGIT, 9],
    ];
    const before = replayBoard(breakdown, moves.slice(0, 2), events, 1);
    expect(before.values.slice(0, 3)).toEqual([0, 1, 0]);
    expect(before.notes[5]).toBe(0b110);
    expect(replayBoard(breakdown, moves.slice(0, 2), events, 2).values[2]).toBe(9);
  });

  it("counts your techniques as the solver counts its steps: each digit's single and each elimination found", () => {
    const yours = [
      mv(5_000, 1, 1, 'HIDDEN_SINGLE_BOX', 5_000),
      mv(60_000, 2, 4, 'X_WING', 55_000, { direct: false, placedBy: 'NAKED_SINGLE', found: ['X_WING', 'NAKED_PAIR'] }),
      mv(61_000, 3, 9, 'NAKED_PAIR', 1_000, { correct: false }),
      mv(70_000, 4, 5, 'HIDDEN_SINGLE_BOX', 9_000),
    ];
    expect(Object.fromEntries(yourTechniqueCounts(yours))).toEqual({ HIDDEN_SINGLE_BOX: 2, NAKED_SINGLE: 1, X_WING: 1, NAKED_PAIR: 1 });
    expect(compareTechniques(breakdown.techniques, yours)).toEqual([
      { strategy: 'HIDDEN_SINGLE_BOX', solver: 4, you: 2 },
      { strategy: 'X_WING', solver: 1, you: 1 },
      { strategy: 'NAKED_SINGLE', solver: 0, you: 1 },
      { strategy: 'NAKED_PAIR', solver: 0, you: 1 },
    ]);
  });

  it('words a tip by how the open move compares with what the digit needed', () => {
    const step = { ...placement(40, 7), text: 'Box 5 has one place left for a 7.' };
    const move = moves[3];
    const easier = tipText(9, { move: 3, sameCell: false, easier: true, step }, move);
    expect(easier.lead).toBe('You spent 2:00 before your 4 in row 1, column 3.');
    expect(easier.move).toBe('An easier move was open: Box 5 has one place left for a 7.');
    expect(easier.lookFor).toBeTruthy();
    expect(tipText(9, { move: 3, sameCell: true, easier: false, step }, move).move).toMatch(/^It was the easiest move on the board: /);
  });

  it('sends nothing for a log without digits', () => {
    expect(logBody(null)).toBeNull();
    expect(logBody({ events: [[1, 2, NOTES, 4]] })).toBeNull();
    expect(logBody({ events: [[1, 2, DIGIT, 4]] })).toEqual({ placements: [[1, 2, 4]], hints: [] });
  });
});
