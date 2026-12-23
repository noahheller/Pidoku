import { describe, expect, it } from 'vitest';
import type { BreakdownStep, PuzzleBreakdown, YourMove } from '../api/client';
import { adjacentMoment, aTechnique, boardAt, checkNotes, compareBody, diagnoseMistake, digitsPlaced, doubledSlips, fixesText, hardSteps, isRewrite, mistakeText, momentsOf, moveKindOf, solutionOf, solverStepFor, stuckLead, stuckMoments, stuckTeaser, stuckThreshold, tipsForNotes, tipText, tookNotes, totalThinkMs, logBody, mistakesOf, moveCaption, nearestVisible, replayBoard, stepHighlight, summaryLine, teaserLine, techniqueLabel, timeOnFixes, valuesAt, visibleSteps, wayOnCell, wayOnText, phasesOf, tipDrill, type MistakeDiagnosis, type ShownTip } from './breakdown';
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

  it('adds up all the time, and the time spent putting things right', () => {
    expect(totalThinkMs(moves)).toBe(200_000);
    // The wrong digit and the erase.
    expect(timeOnFixes(moves)).toEqual({ fixingMs: 65_000, hintedMs: 0 });
    const hinted = [...moves, mv(230_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 2 })];
    expect(timeOnFixes(hinted)).toEqual({ fixingMs: 65_000, hintedMs: 30_000 });
    expect(fixesText(timeOnFixes(hinted))).toBe('About 1:05 on wrong digits and erasing them and 0:30 before digits that came with a hint.');
    expect(fixesText({ fixingMs: 4_000, hintedMs: 0 })).toBeNull();
  });

  it('counts each cell once, and knows a digit written again', () => {
    const rewrite = mv(300_000, 3, 5, null, 90_000);
    const hinted = mv(400_000, 6, 2, 'HIDDEN_SINGLE_BOX', 100_000, { hintSteps: 1 });
    expect(isRewrite(rewrite)).toBe(true);
    expect(isRewrite(moves[0])).toBe(false);
    expect(isRewrite(moves[2])).toBe(false);
    expect(digitsPlaced([...moves, rewrite, hinted])).toBe(4);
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
      "You wrote a 9 in row 1, column 3 after 1:00: not this cell's digit. The digits on the board still allowed a 9 here: a guess, or a misread. You fixed it 0:05 later, before writing another digit. What the board needed then was a naked pair.",
    );
    // A notes pass in the think says so.
    expect(moveCaption(9, moves[3], null, null, 90_000)).toBe('You wrote a 4 in row 1, column 3 after 2:00 (1:30 of it filling in notes). It needed an X-Wing first.');
    expect(moveCaption(9, moves[3], { unshown: 'X_WING', tried: null })).toBe(
      "You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. Your notes didn't show it yet: a good guess, or worked out in your head.",
    );
    expect(moveCaption(9, moves[3], { unshown: 'X_WING', tried: 9 })).toBe(
      'You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. You tried a 9 here first, so it may have been a guess.',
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
    expect(mistakeText(9, 9, noted)).toBe('Your own notes had ruled a 9 out here: a guess, or a misread.');
  });

  it('marks the moments of a solve, one per move, and steps between them', () => {
    const hinted = [...moves, mv(230_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 1 })];
    const moments = momentsOf(hinted, [{ position: 3, unstuck: 'found' }, { position: 5, unstuck: 'hint' }, { position: 1, unstuck: 'guess' }]);
    // Stuck wins over the wrong digit at move 1.
    expect(moments).toEqual([
      { position: 1, kind: 'stuck' },
      { position: 3, kind: 'stuck' },
      { position: 5, kind: 'hint' },
    ]);
    expect(momentsOf(hinted, [])).toEqual([{ position: 1, kind: 'mistake' }]);
    expect(adjacentMoment(moments, 0, 1)).toEqual({ position: 1, kind: 'stuck' });
    expect(adjacentMoment(moments, 3, 1)).toEqual({ position: 5, kind: 'hint' });
    expect(adjacentMoment(moments, 3, -1)).toEqual({ position: 1, kind: 'stuck' });
    expect(adjacentMoment(moments, 1, -1)).toBeNull();
    expect(adjacentMoment(moments, 5, 1)).toBeNull();
  });

  it('finds where the player got stuck: long thinks, hints, and long thinks that ended in a guess', () => {
    const solve = [
      mv(10_000, 1, 1, 'HIDDEN_SINGLE_BOX', 10_000),
      mv(20_000, 2, 4, 'HIDDEN_SINGLE_BOX', 10_000),
      mv(30_000, 3, 5, 'HIDDEN_SINGLE_BOX', 10_000),
      // Over twice the usual 0:10, but under 30 s: not stuck.
      mv(55_000, 4, 6, 'HIDDEN_SINGLE_BOX', 25_000),
      mv(115_000, 5, 2, 'X_WING', 60_000, { direct: false }),
      mv(121_000, 6, 9, 'HIDDEN_SINGLE_BOX', 6_000, { hintSteps: 2 }),
      mv(161_000, 7, 3, 'NAKED_PAIR', 40_000, { correct: false }),
      mv(181_000, 8, 4, 'NAKED_PAIR', 20_000, { correct: false }),
      // A slip after a long think is a wrong digit, not a guess.
      mv(211_000, 9, 1, 'NAKED_PAIR', 30_000, { correct: false }),
    ];
    expect(stuckThreshold(solve)).toBe(30_000);
    // Twice the usual, once that's longer.
    expect(stuckThreshold(solve.map((m) => ({ ...m, thinkMs: m.thinkMs * 2 })))).toBe(40_000);
    const tip: ShownTip = { move: 0, sameCell: true, easier: false, step: placement(1, 1), then: [], skipped: 0 };
    const guess: Pick<MistakeDiagnosis, 'clash'> = { clash: null };
    const stuck = stuckMoments(solve, [tip], new Map([[6, guess], [7, guess], [8, { clash: { type: 'row', index: 1 } }]]));
    expect(stuck.map((s) => [s.position, s.unstuck, s.stuckMs])).toEqual([
      [4, 'found', 60_000],
      [6, 'guess', 40_000],
      // A tipped think always counts, and a hint whatever its think.
      [0, 'found', 10_000],
      [5, 'hint', 6_000],
    ]);
    expect(stuck.find((s) => s.position === 0)?.tip).toBe(tip);
    expect(stuckLead(9, stuck[0], solve[4])).toBe('Stuck 1:00 before your 2 in row 1, column 6, then you found it.');
    expect(stuckLead(9, { stuckMs: 6_000, unstuck: 'hint' }, solve[5])).toBe('Stuck 0:06 before your 9 in row 1, column 7: 2 hint steps got you going.');
    expect(stuckLead(9, stuck[1], solve[6])).toBe('Stuck 0:40 before a 3 in row 1, column 8: not its digit, though the board still allowed it (a guess, or a misread).');
    expect(stuckLead(9, { ...stuck[0], digits: 3 }, solve[4])).toBe('Stuck 1:00 before your 2 in row 1, column 6, then you found it and 2 more digits.');
    // The server's moments, when sent, are the ones that count; a tip still goes with its own.
    const judged = stuckMoments(solve, [tip], new Map(), [
      { move: 0, t: 10_000, cell: 1, thinkMs: 10_000, unstuck: 'found', wayOn: 'NAKED_PAIR', elimination: true, digits: 2 },
      { move: 5, t: 110_000, cell: 6, thinkMs: 6_000, unstuck: 'hint', wayOn: 'HIDDEN_SINGLE_BOX', elimination: false },
      { move: 99, t: 0, cell: 0, thinkMs: 1, unstuck: 'found', wayOn: null, elimination: false },
    ]);
    expect(judged).toEqual([
      { position: 0, stuckMs: 10_000, unstuck: 'found', tip, elimination: true, digits: 2 },
      // An older API doesn't say how many digits were found together.
      { position: 5, stuckMs: 6_000, unstuck: 'hint', tip: null, elimination: false, digits: 1 },
    ]);
  });

  it('sums up where the player got stuck for the result screen', () => {
    const longest = { move: 4, t: 104_000, cell: 5, thinkMs: 130_000, unstuck: 'hint' as const, wayOn: 'NAKED_PAIR', elimination: true };
    expect(stuckTeaser({ count: 3, eliminations: 2, longest })).toBe(
      'Stuck 3 times, 2 of them where the singles had run out and the board needed an elimination. The longest was 2:10, until a hint; the way on was a naked pair.',
    );
    expect(stuckTeaser({ count: 2, eliminations: 2, longest: { ...longest, unstuck: 'guess' } })).toMatch(/^Stuck 2 times, all of them where .*, ending in a wrong digit; /);
    expect(stuckTeaser({ count: 1, eliminations: 0, longest: { ...longest, unstuck: 'found', wayOn: 'HIDDEN_SINGLE_BOX', elimination: false } })).toBe(
      'Stuck once. It was 2:10; the way on was a hidden single (box).',
    );
    expect(stuckTeaser({ count: 0, eliminations: 0, longest: null })).toBe('You never got stuck: no long thinks, hints or guesses.');
  });

  it('sorts each move into kept moving, stuck, after a hint, wrong, or nothing to judge', () => {
    const stuckAt = new Set([3]);
    expect(moveKindOf(moves[0], 0, stuckAt)).toBe('smooth');
    expect(moveKindOf(moves[1], 1, stuckAt)).toBe('mistake');
    expect(moveKindOf(moves[2], 2, stuckAt)).toBe('erase');
    expect(moveKindOf(moves[3], 3, stuckAt)).toBe('stuck');
    expect(moveKindOf(mv(1, 1, 1, 'NAKED_SINGLE', 1, { hintSteps: 1 }), 4, stuckAt)).toBe('hint');
    expect(moveKindOf(mv(1, 1, 1, null, 1), 5, stuckAt)).toBe('again');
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

  it("credits an elimination once the player's notes show it, and carries it on until they do", () => {
    const events = byTime([
      // No 4 in cell 20's notes (cell 21 has none to go by); cell 30 still has its 6.
      [1_000, 20, NOTES, 0b1110],
      [1_000, 30, NOTES, (1 << 6) | (1 << 2)],
      ...digitsOf(yours),
    ]);
    expect(checkNotes(breakdown, yours, events)[1]).toEqual({ credited: ['X_WING'], unshown: null, tried: null });
    // The naked pair turns up in the notes later: it counts at the first digit after.
    const later = byTime([...events, [65_000, 30, NOTES, 1 << 2]]);
    expect(checkNotes(breakdown, yours, later)[3]).toEqual({ credited: ['NAKED_PAIR'], unshown: null, tried: null });
  });

  it("leaves what went into a digit after a hint to the hint", () => {
    const helped = yours.map((m, i) => (i === 1 ? { ...m, hintSteps: 3 } : m));
    expect(checkNotes(breakdown, helped, null)[1]).toEqual({ credited: [], unshown: null, tried: null });
  });

  it("doesn't credit an elimination a lucky guess got past", () => {
    // Notes that still hold the X-Wing's 4.
    const events: LogEvent[] = [[1_000, 20, NOTES, 1 << 4], ...digitsOf(yours)];
    expect(checkNotes(breakdown, yours, events)[1]).toEqual({ credited: [], unshown: 'X_WING', tried: null });
  });

  it("says nothing about the notes when there are none to tell by", () => {
    const elsewhere: LogEvent[] = [[1_000, 50, NOTES, 1 << 4], ...digitsOf(yours)];
    // From the account, no notes taken, and notes only in cells the X-Wing doesn't clear.
    for (const events of [null, digitsOf(yours), elsewhere]) {
      const check = checkNotes(breakdown, yours, events)[1];
      expect(check).toEqual({ credited: [], unshown: null, tried: null });
      expect(moveCaption(9, yours[1], check)).toBe('You wrote a 4 in row 1, column 3 after 0:55. It needed an X-Wing first.');
    }
  });

  it('says how the player got past each technique the puzzle needed', () => {
    const checks = yours.map(() => ({ tried: null }));
    // The solver's X-Wing (found by the player's digit 1), and the naked pair only their route needed.
    expect(hardSteps(breakdown.techniques, yours, checks)).toEqual([
      { strategy: 'X_WING', solver: 1, outcome: 'own', position: 1 },
      { strategy: 'NAKED_PAIR', solver: 0, outcome: 'own', position: 1 },
    ]);
    const helped = yours.map((m, i) => (i === 1 ? { ...m, hintSteps: 1 } : m));
    expect(hardSteps(breakdown.techniques, helped, checks)[0]).toMatchObject({ outcome: 'hint', position: 1 });
    expect(hardSteps(breakdown.techniques, yours, yours.map((_, i) => ({ tried: i === 1 ? 9 : null })))[0]).toMatchObject({ outcome: 'guess', position: 1 });
    // Singles only on the player's side: they went another way.
    expect(hardSteps(breakdown.techniques, [yours[0]], [{ tried: null }])).toEqual([{ strategy: 'X_WING', solver: 1, outcome: 'notNeeded', position: null }]);
  });

  it('counts the slips with a 1 or 5 where both were in', () => {
    const solve = [mv(1, 0, 5, null, 1, { correct: false }), mv(2, 1, 4, null, 1, { correct: false }), mv(3, 2, 1, null, 1, { correct: false })];
    const row = { type: 'row' as const, index: 0 };
    expect(doubledSlips(9, solve, new Map([[0, { clash: row }], [1, { clash: row }], [2, { clash: null }]]))).toBe(1);
  });

  it("doesn't take a candidate the digits already rule out for an elimination in the notes", () => {
    // A 4 in cell 26 (row 3) rules the 4 out of cell 20 anyway.
    const withFour = [mv(500, 26, 4, 'HIDDEN_SINGLE_BOX', 500), ...yours];
    const events = byTime([[1_000, 20, NOTES, 0b1110], ...digitsOf(withFour)]);
    expect(checkNotes(breakdown, withFour, events)[2]).toEqual({ credited: [], unshown: null, tried: null });
  });

  it('takes a wrong digit just before, in the same cell, for a guess', () => {
    const tried = [...yours.slice(0, 1), mv(50_000, 2, 9, 'NAKED_PAIR', 45_000, { correct: false }), mv(55_000, 2, 0, null, 5_000), ...yours.slice(1)];
    expect(checkNotes(breakdown, tried, null)[3]).toEqual({ credited: [], unshown: null, tried: 9 });
    // A 9 already in the row rules it out: a slip, not a guess.
    const slip = [mv(1_000, 5, 9, 'HIDDEN_SINGLE_BOX', 1_000), ...tried];
    expect(checkNotes(breakdown, slip, null)[4]).toEqual({ credited: [], unshown: null, tried: null });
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
    expect(tipText(9, { ...next, sameCell: false }, yours[1]).move).toBe('With what your notes already showed, a way on was: Now the 4 goes here.');
    // Without notes to go by, it stays as the server gave it; two thinks at the same move are one tip.
    expect(tipsForNotes(breakdown, [tip, { ...tip, move: 3 }], yours, null)).toEqual([{ ...tip, then: [], skipped: 0 }]);
  });

  it('words a tip by how the open move compares with what the digit needed', () => {
    const step = { ...placement(40, 7), text: 'Box 5 has one place left for a 7.' };
    const move = moves[3];
    const easier = tipText(9, { move: 3, sameCell: false, easier: true, step, then: [] }, move);
    expect(easier.lead).toBe('You spent 2:00 before your 4 in row 1, column 3.');
    // Never "an easier move was open": that judges the order the player looks in.
    expect(easier.move).toBe('A way on then: Box 5 has one place left for a 7.');
    expect(easier.lookFor).toBeTruthy();
    expect(tipText(9, { move: 3, sameCell: true, easier: false, step, then: [] }, move).move).toMatch(/^It was the easiest move on the board: /);
  });

  it('sends nothing for a log without digits', () => {
    expect(logBody(null)).toBeNull();
    expect(logBody({ events: [[1, 2, NOTES, 4]] })).toBeNull();
    expect(logBody({ events: [[1, 2, DIGIT, 4]] })).toEqual({ placements: [[1, 2, 4]], hints: [] });
  });

  it("sends what the player said they weren't stuck at, with the log or without one", () => {
    const body = { placements: [[1, 2, 4]] as [number, number, number][], hints: [] };
    expect(compareBody(body, [])).toBe(body);
    expect(compareBody(body, [1])).toEqual({ ...body, notStuck: [1] });
    expect(compareBody(null, [])).toBeNull();
    expect(compareBody(null, [5, 9])).toEqual({ notStuck: [5, 9] });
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

  it('gives a way on from the board just before a move, and points at it', () => {
    const elsewhere = own('X_WING', { direct: false, before: before('HIDDEN_SINGLE_BOX', 7, 1, 3) });
    expect(wayOnText(9, elsewhere)).toBe('A way on then was a hidden single (box): a 1 in row 1, column 8.');
    expect(wayOnCell(elsewhere)).toBe(7);
    const elimination = own('X_WING', { direct: false, before: before('NAKED_PAIR', null, null, 0) });
    expect(wayOnText(9, elimination)).toBe('A way on then was a naked pair.');
    expect(wayOnCell(elimination)).toBeNull();
    // The way on was this very digit: nothing else to point at.
    const same = own('HIDDEN_SINGLE_BOX', { before: before('HIDDEN_SINGLE_BOX', 5, 4, 3) });
    expect(wayOnText(9, same)).toBe('The way on was this very digit: a hidden single (box).');
    expect(wayOnCell(same)).toBeNull();
    // An older API without the context.
    expect(wayOnText(9, mv(1, 1, 1, 'HIDDEN_SINGLE_BOX', 1))).toBeNull();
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
