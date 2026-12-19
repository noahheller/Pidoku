import { describe, expect, it } from 'vitest';
import type { BreakdownStep, PuzzleBreakdown, YourMove } from '../api/client';
import { adjacentMoment, aTechnique, boardAt, checkNotes, compareTechniques, diagnoseMistake, digitsPlaced, directShare, hardestNeeded, isRewrite, longThinkItems, mistakeText, momentsOf, solutionOf, solverStepFor, tipsForNotes, tipText, tookNotes, totalThinkMs, yourTechniqueCounts, logBody, longestThinks, mistakesOf, moveCaption, nearestVisible, replayBoard, stepHighlight, summaryLine, teaserLine, techniqueLabel, thinkByTechnique, valuesAt, visibleSteps, verdictOf, verdictText, easierCell, timeLost, timeLostText, phasesOf, tipDrill, type ShownTip } from './breakdown';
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

type Removed = YourMove['removed'];

function mv(t: number, cell: number, digit: number, strategy: string | null, thinkMs: number, { correct = true, direct = true, placedBy = null as string | null, found = [] as string[], removed = null as Removed | null, hintSteps = 0 } = {}): YourMove {
  return { t, cell, digit, correct, strategy, direct, thinkMs, placedBy: placedBy ?? (correct && direct ? strategy : null), found, removed: removed ?? found.map(() => []), hintSteps };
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

  it('adds up the time by what each correct digit needed, and the rest so it all adds up', () => {
    const split = thinkByTechnique(moves);
    expect(split.techniques).toEqual([
      { strategy: 'X_WING', count: 1, thinkMs: 120_000 },
      { strategy: 'HIDDEN_SINGLE_BOX', count: 2, thinkMs: 15_000 },
    ]);
    // The wrong digit and the erase.
    expect(split.fixing).toEqual({ count: 2, thinkMs: 65_000 });
    expect(totalThinkMs(moves)).toBe(200_000);

    const more = [...moves, mv(230_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 2 }), mv(240_000, 5, 2, null, 10_000, { direct: false }), mv(241_000, 5, 2, null, 1_000)];
    const all = thinkByTechnique(more);
    expect(all.hinted).toEqual({ count: 1, thinkMs: 30_000 });
    expect(all.unknown).toEqual({ count: 1, thinkMs: 10_000 });
    // The digit written again is a fix.
    expect(all.fixing).toEqual({ count: 3, thinkMs: 66_000 });
    const sum = all.techniques.reduce((n, t) => n + t.thinkMs, 0) + all.hinted.thinkMs + all.unknown.thinkMs + all.fixing.thinkMs;
    expect(sum).toBe(totalThinkMs(more));
  });

  it("counts each cell once, and leaves digits written again or after a hint out of the longest thinks", () => {
    const rewrite = mv(300_000, 3, 5, null, 90_000);
    const hinted = mv(400_000, 6, 2, 'HIDDEN_SINGLE_BOX', 100_000, { hintSteps: 1 });
    expect(isRewrite(rewrite)).toBe(true);
    expect(isRewrite(moves[0])).toBe(false);
    expect(isRewrite(moves[2])).toBe(false);
    expect(digitsPlaced([...moves, rewrite, hinted])).toBe(4);
    expect(longestThinks([...moves, rewrite, hinted], 2).map((m) => m.cell)).toEqual([2, 3]);
  });

  it("sets the hardest technique the player's own digits needed, and how many were straight from the board", () => {
    expect(hardestNeeded(moves)).toBe('X_WING');
    // A hinted digit isn't the player's own.
    expect(hardestNeeded([moves[0], mv(10_000, 2, 4, 'X_WING', 5_000, { direct: false, hintSteps: 1 })])).toBe('HIDDEN_SINGLE_BOX');
    expect(directShare(moves)).toBeCloseTo(2 / 3);
    expect(directShare([])).toBeNull();
  });

  it('picks the longest thinks over correct digits and the wrong digits', () => {
    expect(longestThinks(moves, 2).map((m) => m.cell)).toEqual([2, 3]);
    expect(mistakesOf(moves)).toEqual([moves[1]]);
  });

  it('describes a move for the replay', () => {
    expect(moveCaption(9, moves[3])).toBe('You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first.');
    expect(moveCaption(9, moves[1])).toContain('not this cell\'s digit. What the board needed then was a naked pair.');
    expect(moveCaption(9, moves[2])).toBe('You erased row 1, column 3.');
    expect(moveCaption(9, mv(10_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 2 }))).toBe(
      'You wrote a 6 in row 1, column 5 after 0:30, with 2 hint steps. It needed a naked single.',
    );
    expect(moveCaption(9, moves[1], null, { clash: null, againstNotes: false, stayedMs: 5_000, digitsWhile: 0 })).toBe(
      "You wrote a 9 in row 1, column 3 after 1:00: not this cell's digit. A guess: the digits on the board still allowed a 9 here. You fixed it 0:05 later, before writing another digit. What the board needed then was a naked pair.",
    );
    expect(moveCaption(9, moves[3], { unshown: 'X_WING', tried: null })).toBe(
      "You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. Your notes didn't show it yet: a good guess, or worked out in your head.",
    );
    expect(moveCaption(9, moves[3], { unshown: 'X_WING', tried: 9 })).toBe(
      'You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. You tried a 9 here first, so this looks like a guess.',
    );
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

  it("marks wrong digits in the replay with the solution from the solver's steps", () => {
    // These steps don't fill the board: no solution to go by.
    expect(solutionOf(breakdown)).toBeNull();
    expect(replayBoard(breakdown, moves, [], 0).puzzle.solution).toBeNull();
    const full = Array.from({ length: 81 }, (_, cell) => placement(cell, (cell % 9) + 1));
    const solved = { ...breakdown, steps: full };
    expect(solutionOf(solved)?.slice(0, 3)).toEqual([1, 2, 3]);
    expect(replayBoard(solved, moves, [], 0).puzzle.solution).toEqual(solutionOf(solved));
    expect(solutionOf({ ...breakdown, steps: null })).toBeNull();
  });

  it("finds the solver's step that placed a digit", () => {
    expect(solverStepFor(steps, 2, 4)).toBe(3);
    expect(solverStepFor(steps, 2, 5)).toBeNull();
    expect(solverStepFor(null, 2, 4)).toBeNull();
  });

  it('tells a slip from a guess, and how long a wrong digit stayed', () => {
    const d = (ms: YourMove[], i: number, events: LogEvent[] | null = null) => diagnoseMistake(breakdown, ms, events ?? digitsOf(ms), i, events !== null);
    // A 4 already in row 1.
    const slip = [mv(1_000, 0, 4, 'HIDDEN_SINGLE_BOX', 1_000), mv(10_000, 5, 4, 'NAKED_SINGLE', 9_000, { correct: false }), mv(20_000, 6, 9, 'HIDDEN_SINGLE_BOX', 10_000), mv(30_000, 7, 2, 'HIDDEN_SINGLE_BOX', 10_000), mv(50_000, 5, 0, null, 20_000)];
    const slipped = d(slip, 1);
    expect(slipped).toEqual({ clash: { type: 'row', index: 0 }, againstNotes: false, stayedMs: 40_000, digitsWhile: 2 });
    expect(mistakeText(9, 4, slipped)).toBe('Row 1 already had its 4: a slip. It stayed 0:40, through 2 more digits.');
    // Two 5s in column 1 already: a 1 or 5 is a slip only once both are in.
    const fives = [mv(1_000, 0, 5, 'HIDDEN_SINGLE_BOX', 1_000), mv(2_000, 9, 5, 'HIDDEN_SINGLE_BOX', 1_000), mv(3_000, 18, 5, 'NAKED_SINGLE', 1_000, { correct: false })];
    const both = d(fives, 2);
    expect(both.clash).toEqual({ type: 'column', index: 0 });
    expect(both.stayedMs).toBeNull();
    expect(mistakeText(9, 5, both)).toBe('Column 1 already had both its 5s: a slip.');
    expect(d(fives.slice(1), 1).clash).toBeNull();
    // Nothing rules it out: a guess, against the player's own notes when they had left it out.
    const guess = [mv(5_000, 40, 9, 'NAKED_SINGLE', 5_000, { correct: false })];
    expect(d(guess, 0)).toEqual({ clash: null, againstNotes: false, stayedMs: null, digitsWhile: 0 });
    const noted = d(guess, 0, byTime([[1_000, 40, NOTES, (1 << 2) | (1 << 4)], ...digitsOf(guess)]));
    expect(noted.againstNotes).toBe(true);
    expect(mistakeText(9, 9, noted)).toBe('A guess, against your own notes: they had ruled a 9 out here.');
  });

  it('marks the moments of a solve, one per move, and steps between them', () => {
    const thinks = longestThinks(moves, 2);
    const hinted = [...moves, mv(230_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 1 })];
    const moments = momentsOf(hinted, [{ move: 3 }], thinks);
    // The tip wins over the long think at move 3.
    expect(moments).toEqual([
      { position: 1, kind: 'mistake' },
      { position: 3, kind: 'tip' },
      { position: 4, kind: 'think' },
      { position: 5, kind: 'hint' },
    ]);
    expect(adjacentMoment(moments, 0, 1)).toEqual({ position: 1, kind: 'mistake' });
    expect(adjacentMoment(moments, 3, 1)).toEqual({ position: 4, kind: 'think' });
    expect(adjacentMoment(moments, 3, -1)).toEqual({ position: 1, kind: 'mistake' });
    expect(adjacentMoment(moments, 1, -1)).toBeNull();
    expect(adjacentMoment(moments, 5, 1)).toBeNull();
  });

  it('puts the tips with the longest thinks, longest first', () => {
    const tip: ShownTip = { move: 4, sameCell: true, easier: false, step: placement(3, 5), then: [], skipped: 0 };
    const items = longThinkItems(moves, [tip], 1);
    expect(items).toEqual([
      { position: 3, tip: null },
      { position: 4, tip },
    ]);
    expect(longThinkItems(moves, [tip], 3, 1)).toEqual([{ position: 3, tip: null }]);
  });

  // The X-Wing clears 4s from row 3 (cells 20 and 21), the naked pair a 6 from cell 30.
  const xWing = [{ cell: 20, digit: 4 }, { cell: 21, digit: 4 }];
  const nakedPair = [{ cell: 30, digit: 6 }];
  const yours = [
    mv(5_000, 1, 1, 'HIDDEN_SINGLE_BOX', 5_000),
    mv(60_000, 2, 4, 'X_WING', 55_000, { direct: false, placedBy: 'NAKED_SINGLE', found: ['X_WING', 'NAKED_PAIR'], removed: [xWing, nakedPair] }),
    mv(61_000, 3, 9, 'NAKED_PAIR', 1_000, { correct: false }),
    mv(70_000, 4, 5, 'HIDDEN_SINGLE_BOX', 9_000),
  ];
  const digitsOf = (ms: YourMove[]): LogEvent[] => ms.map((m) => [m.t, m.cell, DIGIT, m.digit]);
  const byTime = (events: LogEvent[]): LogEvent[] => events.sort((a, b) => a[0] - b[0]);

  it("counts your techniques as the solver counts its steps: each digit's single and each elimination your notes show", () => {
    const events = byTime([
      // No 4 in cell 20's notes (cell 21 has none to go by); cell 30 still has its 6.
      [1_000, 20, NOTES, 0b1110],
      [1_000, 30, NOTES, (1 << 6) | (1 << 2)],
      ...digitsOf(yours),
    ]);
    const checks = checkNotes(breakdown, yours, events);
    expect(checks[1]).toEqual({ credited: ['X_WING'], unshown: null, tried: null });
    expect(Object.fromEntries(yourTechniqueCounts(yours, checks))).toEqual({ HIDDEN_SINGLE_BOX: 2, NAKED_SINGLE: 1, X_WING: 1 });
    // The naked pair the notes don't show is a maybe: in their head, or not needed after all.
    expect(compareTechniques(breakdown.techniques, yours, checks)).toEqual([
      { strategy: 'HIDDEN_SINGLE_BOX', solver: 4, you: 2, maybe: 0, hinted: 0 },
      { strategy: 'X_WING', solver: 1, you: 1, maybe: 0, hinted: 0 },
      { strategy: 'NAKED_SINGLE', solver: 0, you: 1, maybe: 0, hinted: 0 },
      { strategy: 'NAKED_PAIR', solver: 0, you: 0, maybe: 1, hinted: 0 },
    ]);

    // The naked pair turns up in the notes later: it counts at the first digit after.
    const later = byTime([...events, [65_000, 30, NOTES, 1 << 2]]);
    const laterChecks = checkNotes(breakdown, yours, later);
    expect(laterChecks[3]).toEqual({ credited: ['NAKED_PAIR'], unshown: null, tried: null });
    expect(yourTechniqueCounts(yours, laterChecks).get('NAKED_PAIR')).toBe(1);
  });

  it("counts what went into a digit after a hint as the hint's, not the player's", () => {
    const helped = yours.map((m, i) => (i === 1 ? { ...m, hintSteps: 3 } : m));
    const checks = checkNotes(breakdown, helped, null);
    // Nothing of the hint's waits to be found in the notes.
    expect(checks[1]).toEqual({ credited: [], unshown: null, tried: null });
    expect(Object.fromEntries(yourTechniqueCounts(helped, checks))).toEqual({ HIDDEN_SINGLE_BOX: 2 });
    expect(compareTechniques(breakdown.techniques, helped, checks)).toEqual([
      { strategy: 'HIDDEN_SINGLE_BOX', solver: 4, you: 2, maybe: 0, hinted: 0 },
      { strategy: 'X_WING', solver: 1, you: 0, maybe: 0, hinted: 1 },
      { strategy: 'NAKED_SINGLE', solver: 0, you: 0, maybe: 0, hinted: 1 },
      { strategy: 'NAKED_PAIR', solver: 0, you: 0, maybe: 0, hinted: 1 },
    ]);
  });

  it("doesn't count an elimination a lucky guess got past", () => {
    // No notes at all, then notes that still hold the X-Wing's 4.
    for (const events of [null, [[1_000, 20, NOTES, 1 << 4] as LogEvent, ...digitsOf(yours)]]) {
      const checks = checkNotes(breakdown, yours, events);
      expect(checks[1]).toEqual({ credited: [], unshown: 'X_WING', tried: null });
      // Nor the single that filled the cell: the guess filled it.
      expect(Object.fromEntries(yourTechniqueCounts(yours, checks))).toEqual({ HIDDEN_SINGLE_BOX: 2 });
      // Each counts as a maybe instead: a guess, or done in their head.
      expect(compareTechniques(breakdown.techniques, yours, checks)).toEqual([
        { strategy: 'HIDDEN_SINGLE_BOX', solver: 4, you: 2, maybe: 0, hinted: 0 },
        { strategy: 'X_WING', solver: 1, you: 0, maybe: 1, hinted: 0 },
        { strategy: 'NAKED_SINGLE', solver: 0, you: 0, maybe: 1, hinted: 0 },
        { strategy: 'NAKED_PAIR', solver: 0, you: 0, maybe: 1, hinted: 0 },
      ]);
    }
  });

  it("doesn't take a candidate the digits already rule out for an elimination in the notes", () => {
    // A 4 in cell 26 (row 3) rules the 4 out of cell 20 anyway.
    const withFour = [mv(500, 26, 4, 'HIDDEN_SINGLE_BOX', 500), ...yours];
    const events = byTime([[1_000, 20, NOTES, 0b1110], ...digitsOf(withFour)]);
    expect(checkNotes(breakdown, withFour, events)[2]).toEqual({ credited: [], unshown: 'X_WING', tried: null });
  });

  it('takes a wrong digit just before, in the same cell, for a guess', () => {
    const tried = [...yours.slice(0, 1), mv(50_000, 2, 9, 'NAKED_PAIR', 45_000, { correct: false }), mv(55_000, 2, 0, null, 5_000), ...yours.slice(1)];
    expect(checkNotes(breakdown, tried, null)[3]).toEqual({ credited: [], unshown: 'X_WING', tried: 9 });
    // A 9 already in the row rules it out: a slip, not a guess.
    const slip = [mv(1_000, 5, 9, 'HIDDEN_SINGLE_BOX', 1_000), ...tried];
    expect(checkNotes(breakdown, slip, null)[4]).toEqual({ credited: [], unshown: 'X_WING', tried: null });
    // Right after a correct digit in that cell (written again), it's not a guess either.
    const rewritten = [...yours.slice(0, 1), mv(50_000, 2, 9, 'NAKED_PAIR', 45_000, { correct: false }), mv(52_000, 2, 4, 'X_WING', 2_000, { direct: false }), ...yours.slice(1)];
    expect(checkNotes(breakdown, rewritten, null)[3].tried).toBeNull();
  });

  it('knows whether the player took any notes', () => {
    expect(tookNotes(digitsOf(yours))).toBe(false);
    expect(tookNotes([[1_000, 20, NOTES, 0]])).toBe(false);
    expect(tookNotes([[1_000, 20, NOTES, 0b110], ...digitsOf(yours)])).toBe(true);
  });

  it("moves a tip on past the moves the player's notes already show", () => {
    const pair = { ...elimination(notes), strategy: 'NAKED_PAIR', eliminations: [{ cell: 20, digit: 4 }], text: 'A naked pair.' };
    const digit = { ...placement(2, 4), text: 'Now the 4 goes here.' };
    const tip = { move: 1, sameCell: false, easier: true, step: pair, then: [{ move: 1, sameCell: true, easier: false, step: digit, then: [] }] };
    // Their notes still hold the 4 the pair rules out: the pair is the tip.
    const [own] = tipsForNotes(breakdown, [tip], yours, byTime([[1_000, 20, NOTES, 0b10110], ...digitsOf(yours)]));
    expect(own).toMatchObject({ move: 1, skipped: 0, step: pair });
    // They'd found it: the tip is the digit it opens up.
    const [next] = tipsForNotes(breakdown, [tip], yours, byTime([[1_000, 20, NOTES, 0b110], ...digitsOf(yours)]));
    expect(next).toMatchObject({ move: 1, skipped: 1, sameCell: true, step: digit });
    expect(tipText(9, next, yours[1]).move).toBe('With what your notes already showed, it was the next move: Now the 4 goes here.');
    // Without notes to go by, it stays as the server gave it; two thinks at the same move are one tip.
    expect(tipsForNotes(breakdown, [tip, { ...tip, move: 3 }], yours, null)).toEqual([{ ...tip, then: [], skipped: 0 }]);
  });

  it('words a tip by how the open move compares with what the digit needed', () => {
    const step = { ...placement(40, 7), text: 'Box 5 has one place left for a 7.' };
    const move = moves[3];
    const easier = tipText(9, { move: 3, sameCell: false, easier: true, step, then: [] }, move);
    expect(easier.lead).toBe('You spent 2:00 before your 4 in row 1, column 3.');
    expect(easier.move).toBe('An easier move was open: Box 5 has one place left for a 7.');
    expect(easier.lookFor).toBeTruthy();
    expect(tipText(9, { move: 3, sameCell: true, easier: false, step, then: [] }, move).move).toMatch(/^It was the easiest move on the board: /);
  });

  it('sends nothing for a log without digits', () => {
    expect(logBody(null)).toBeNull();
    expect(logBody({ events: [[1, 2, NOTES, 4]] })).toBeNull();
    expect(logBody({ events: [[1, 2, DIGIT, 4]] })).toEqual({ placements: [[1, 2, 4]], hints: [] });
  });

  it('sends the notes along when asked, and only when the log has them all', () => {
    const events: LogEvent[] = [[5, 3, NOTES, 6], [3, 4, NOTES, 2], [8, 2, DIGIT, 4]];
    // On the clock the digits go on: never backwards.
    expect(logBody({ events, notesTruncated: false }, true)).toEqual({ placements: [[8, 2, 4]], hints: [], notes: [[5, 3, 6], [5, 4, 2]] });
    expect(logBody({ events, notesTruncated: true }, true)).toEqual({ placements: [[8, 2, 4]], hints: [] });
    expect(logBody({ events, notesTruncated: false })).toEqual({ placements: [[8, 2, 4]], hints: [] });
  });
});

describe('the deep dive', () => {
  const before = (easiest: string | null, cell: number | null, digit: number | null, options: number) => ({ easiest, cell, digit, options });
  const own = (strategy: string, extra: Partial<YourMove>) => ({ ...mv(10_000, 5, 4, strategy, 10_000), ...extra });

  it('judges each move on the board the player had', () => {
    expect(verdictOf(own('HIDDEN_SINGLE_BOX', { before: before('HIDDEN_SINGLE_BOX', 5, 4, 3), cheapest: true }))).toBe('easiest');
    expect(verdictOf(own('HIDDEN_SINGLE_LINE', { before: before('HIDDEN_SINGLE_BOX', 7, 1, 3), cheapest: false }))).toBe('single');
    expect(verdictOf(own('NAKED_PAIR', { direct: false, placedBy: 'NAKED_SINGLE', before: before('NAKED_PAIR', null, null, 0) }))).toBe('found');
    expect(verdictOf(own('NAKED_PAIR', { direct: false, placedBy: 'NAKED_SINGLE', before: before('HIDDEN_SINGLE_BOX', 7, 1, 2) }))).toBe('longWay');
    expect(verdictOf(own('HIDDEN_SINGLE_BOX', { direct: false, placedBy: 'HIDDEN_SINGLE_BOX', before: before('HIDDEN_SINGLE_BOX', 7, 1, 2) }))).toBe('ahead');
    expect(verdictOf(own('HIDDEN_SINGLE_BOX', { before: null }))).toBe('unknown');
    expect(verdictOf(own('HIDDEN_SINGLE_BOX', { hintSteps: 1, before: before('HIDDEN_SINGLE_BOX', 5, 4, 3), cheapest: true }))).toBe('hinted');
    expect(verdictOf(own('HIDDEN_SINGLE_BOX', { before: before('HIDDEN_SINGLE_BOX', 5, 4, 3), cheapest: true }), { tried: 2 })).toBe('guessed');
    // An older API without the context: nothing to judge by.
    expect(verdictOf(mv(1, 1, 1, 'HIDDEN_SINGLE_BOX', 1))).toBe('unknown');
    expect(verdictOf(moves[1], null, { clash: { type: 'row', index: 0 } })).toBe('slip');
    expect(verdictOf(moves[1], null, { clash: null })).toBe('wrongGuess');
    expect(verdictOf(moves[2])).toBe('erase');
    expect(verdictOf(mv(1, 1, 1, null, 1))).toBe('again');
  });

  it('says what was easier, and points at it', () => {
    const single = own('HIDDEN_SINGLE_LINE', { before: before('HIDDEN_SINGLE_BOX', 7, 1, 3), cheapest: false });
    expect(verdictText(9, single, 'single')).toBe('Easier still was a hidden single (box): a 1 in row 1, column 8.');
    expect(easierCell(single, 'single')).toBe(7);
    const longWay = own('NAKED_PAIR', { direct: false, before: before('HIDDEN_SINGLE_BOX', 7, 1, 2) });
    expect(verdictText(9, longWay, 'longWay')).toBe('2 cells could still take a single then, a 1 in row 1, column 8 the easiest.');
    expect(easierCell(own('HIDDEN_SINGLE_BOX', { before: before('HIDDEN_SINGLE_BOX', 5, 4, 3) }), 'easiest')).toBeNull();
    // The easiest move was this very digit, by another single: nothing else to point at.
    expect(easierCell(own('HIDDEN_SINGLE_LINE', { before: before('HIDDEN_SINGLE_BOX', 5, 4, 3) }), 'single')).toBeNull();
  });

  it('adds up the time lost past the usual think', () => {
    const solve = [
      own('HIDDEN_SINGLE_BOX', { thinkMs: 10_000 }),
      own('HIDDEN_SINGLE_BOX', { thinkMs: 12_000 }),
      own('HIDDEN_SINGLE_BOX', { thinkMs: 8_000 }),
      own('HIDDEN_SINGLE_LINE', { thinkMs: 70_000 }),
      own('NAKED_PAIR', { thinkMs: 5_000 }),
      { ...moves[1], thinkMs: 20_000 },
      own('HIDDEN_SINGLE_BOX', { thinkMs: 30_000, hintSteps: 1 }),
    ];
    const lost = timeLost(solve, ['easiest', 'easiest', 'easiest', 'single', 'longWay', 'slip', 'hinted']);
    // The usual think before the easiest move is 0:10; the long way round under it lost nothing.
    expect(lost).toEqual({ usualMs: 10_000, detourMs: 60_000, detours: 1, fixingMs: 20_000, hintedMs: 30_000 });
    expect(timeLostText(lost)).toBe('About 1:00 on longer looks while an easier move was open, 0:20 on wrong digits and erasing them and 0:30 before digits that came with a hint.');
    expect(timeLostText({ usualMs: 1, detourMs: 4_000, detours: 1, fixingMs: 0, hintedMs: 0 })).toBeNull();
  });

  it('splits the solve where the solver met its eliminations', () => {
    // The solver places cells 0 and 1, eliminates, then places 2 (the digit after) and 3.
    const solve = [mv(1, 0, 3, 'HIDDEN_SINGLE_BOX', 1_000), mv(2, 1, 1, 'HIDDEN_SINGLE_BOX', 2_000), moves[1], mv(4, 2, 4, 'X_WING', 4_000, { direct: false }), mv(5, 3, 1, 'HIDDEN_SINGLE_BOX', 5_000)];
    const phases = phasesOf(breakdown, solve);
    expect(phases?.map((p) => [p.name, p.from, p.to, p.digits])).toEqual([['opening', 0, 2, 2], ['middle', 2, 4, 1], ['finish', 4, 5, 1]]);
    expect(phases?.[1].thinkMs).toBe(64_000);
    expect(phases?.[1].needed).toEqual(['X_WING']);
    // Singles all the way: no middle to speak of.
    expect(phasesOf({ ...breakdown, steps: [placement(0, 3), placement(1, 1)] }, solve)).toBeNull();
    expect(phasesOf({ ...breakdown, steps: null }, solve)).toBeNull();
  });

  it('makes a tip into a board to try, graded by every move that finds it', () => {
    const tip = {
      move: 3,
      sameCell: false,
      easier: true,
      step: placement(2, 4),
      then: [],
      board: givens.map((_, i) => (i < 2 ? i + 1 : 0)),
      answers: [{ cell: 2, digit: 4, eliminations: null }, { cell: 3, digit: 1, eliminations: null }],
    };
    const drill = tipDrill(breakdown, tip);
    expect(drill?.moves).toEqual([{ cell: 2, digit: 4 }, { cell: 3, digit: 1 }]);
    expect(drill?.def.board.slice(0, 3)).toEqual([1, 2, 0]);
    expect(drill?.keepNotes).toBe(false);
    const removal = tipDrill(breakdown, { ...tip, step: elimination(notes), answers: [{ cell: null, digit: null, eliminations: [{ cell: 9, digit: 4 }] }] });
    expect(removal?.moves).toEqual([{ eliminations: [{ cell: 9, digit: 4 }] }]);
    expect(removal?.def.notes).toEqual(notes);
    // From an older API, nothing to try.
    expect(tipDrill(breakdown, { ...tip, board: undefined })).toBeNull();
  });
});
