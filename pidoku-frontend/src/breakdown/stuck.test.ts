import { describe, expect, it } from 'vitest';
import type { BreakdownTip, YourMove } from './api';
import { stuckLead, stuckMoments, stuckTeaser, teaserLine, wayOnCell, wayOnText, yourSolveLine } from './stuck';
import { guess, mv, placement } from './testBreakdown';

describe('where the player got stuck', () => {
  it("goes by the server's stuck moments, each with its tip", () => {
    const solve = [mv(10_000, 1, 1, 'HIDDEN_SINGLE_BOX', 10_000), mv(16_000, 6, 9, 'HIDDEN_SINGLE_BOX', 6_000, { hintSteps: 2 }), mv(56_000, 7, 3, 'NAKED_PAIR', 40_000, { correct: false, mistake: guess })];
    const tip: BreakdownTip = { move: 0, sameCell: true, easier: false, step: placement(1, 1), then: [], skipped: 0 };
    const stuck = stuckMoments(solve, [tip], [
      { move: 2, t: 56_000, cell: 7, thinkMs: 40_000, unstuck: 'guess', wayOn: 'NAKED_PAIR', elimination: true, digits: 1 },
      { move: 0, t: 10_000, cell: 1, thinkMs: 10_000, unstuck: 'found', wayOn: 'NAKED_PAIR', elimination: true, digits: 2 },
      { move: 1, t: 16_000, cell: 6, thinkMs: 6_000, unstuck: 'hint', wayOn: 'HIDDEN_SINGLE_BOX', elimination: false },
      { move: 99, t: 0, cell: 0, thinkMs: 1, unstuck: 'found', wayOn: null, elimination: false },
    ]);
    expect(stuck).toEqual([
      { position: 2, stuckMs: 40_000, unstuck: 'guess', tip: null, elimination: true, digits: 1 },
      { position: 0, stuckMs: 10_000, unstuck: 'found', tip, elimination: true, digits: 2 },
      // An older API doesn't say how many digits were found together.
      { position: 1, stuckMs: 6_000, unstuck: 'hint', tip: null, elimination: false, digits: 1 },
    ]);
    expect(stuckMoments(solve, [tip], null)).toEqual([]);
    expect(stuckLead(9, { stuckMs: 60_000, unstuck: 'found' }, solve[0])).toBe('Stuck 1:00 before your 1 in row 1, column 2, then you found it.');
    expect(stuckLead(9, { stuckMs: 60_000, unstuck: 'found', digits: 3 }, solve[0])).toBe('Stuck 1:00 before your 1 in row 1, column 2, then you found it and 2 more digits.');
    expect(stuckLead(9, stuck[2], solve[1])).toBe('Stuck 0:06 before your 9 in row 1, column 7: 2 hint steps got you going.');
    expect(stuckLead(9, stuck[0], solve[2])).toBe('Stuck 0:40 before a 3 in row 1, column 8: not its digit, though the board still allowed it (a guess, or a misread).');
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

  it('says what the longest think needed', () => {
    expect(teaserLine({ t: 190_000, thinkMs: 130_000, cell: 2, strategy: 'X_WING', direct: false })).toBe(
      'Longest time spent thinking: 2:10, before a digit that needed an X-Wing first.',
    );
    expect(teaserLine({ t: 5_000, thinkMs: 5_000, cell: 1, strategy: 'HIDDEN_SINGLE_BOX', direct: true })).toMatch(/needed a hidden single/i);
    expect(teaserLine({ t: 5_000, thinkMs: 5_000, cell: 1, strategy: null, direct: true })).toBe('Longest time spent thinking: 0:05.');
  });

  it('gives everyone a line on their own solve, from an older API too', () => {
    const longestThink = { t: 5_000, thinkMs: 5_000, cell: 1, strategy: null, direct: true };
    expect(yourSolveLine({ stuck: { thresholdMs: 30_000, count: 0, eliminations: 0, longest: null, moments: null }, longestThink })).toMatch(/^You never got stuck/);
    expect(yourSolveLine({ longestThink })).toBe('Longest time spent thinking: 0:05.');
    expect(yourSolveLine({ longestThink: null })).toBeNull();
    expect(yourSolveLine(null)).toBeNull();
  });
});

describe('a way on', () => {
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
    expect(wayOnText(9, same)).toBe('A way on then was this very digit: a hidden single (box).');
    expect(wayOnCell(same)).toBeNull();
    // Before a wrong digit, it can be the same cell with another digit: said, not judged, and nowhere else to point.
    const wrong = own('NAKED_SINGLE', { correct: false, before: before('NAKED_SINGLE', 5, 6, 3) });
    expect(wayOnText(9, wrong)).toBe('A way on then was a naked single: a 6 in that same cell.');
    expect(wayOnCell(wrong)).toBeNull();
    // An older API without the context.
    expect(wayOnText(9, mv(1, 1, 1, 'HIDDEN_SINGLE_BOX', 1))).toBeNull();
  });
});
