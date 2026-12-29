import { describe, expect, it } from 'vitest';
import { digitsPlaced, fixesText, hardSteps, isRewrite, phasesOf, timeOnFixes, totalThinkMs } from './moves';
import { breakdown, moves, mv, placement } from './testBreakdown';

describe("the player's moves", () => {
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
});

describe('hardSteps', () => {
  const yours = [
    mv(5_000, 1, 1, 'HIDDEN_SINGLE_BOX', 5_000),
    mv(60_000, 2, 4, 'X_WING', 55_000, { direct: false, placedBy: 'NAKED_SINGLE', found: ['X_WING', 'NAKED_PAIR'] }),
    mv(61_000, 3, 9, 'NAKED_PAIR', 1_000, { correct: false }),
    mv(70_000, 4, 5, 'HIDDEN_SINGLE_BOX', 9_000),
  ];

  it('says how the player got past each technique the puzzle needed', () => {
    const tried = (digit: number | null) => ({ credited: [], unshown: null, tried: digit });
    // The solver's X-Wing (found by the player's digit 1), and the naked pair only their route needed.
    expect(hardSteps(breakdown.techniques, yours)).toEqual([
      { strategy: 'X_WING', solver: 1, outcome: 'own', position: 1 },
      { strategy: 'NAKED_PAIR', solver: 0, outcome: 'own', position: 1 },
    ]);
    const helped = yours.map((m, i) => (i === 1 ? { ...m, hintSteps: 1 } : m));
    expect(hardSteps(breakdown.techniques, helped)[0]).toMatchObject({ outcome: 'hint', position: 1 });
    expect(hardSteps(breakdown.techniques, yours.map((m, i) => ({ ...m, check: tried(i === 1 ? 9 : null) })))[0]).toMatchObject({ outcome: 'guess', position: 1 });
    // Singles only on the player's side: they went another way.
    expect(hardSteps(breakdown.techniques, [yours[0]])).toEqual([{ strategy: 'X_WING', solver: 1, outcome: 'notNeeded', position: null }]);
  });
});
