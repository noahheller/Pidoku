import { describe, expect, it } from 'vitest';
import { stuckMoments } from './stuck';
import { breakdown, elimination, givens, moves, mv, notes, placement } from './testBreakdown';
import { tipDrill, tipsOf, tipText, tryText } from './tips';

describe('tips', () => {
  it('puts the tips with the stuck moments they are for, longest first, whichever way each ended', () => {
    const tip = (move: number, cell: number) => ({ move, sameCell: false, easier: false, step: placement(cell, 7), then: [] });
    const moment = (move: number, thinkMs: number, unstuck: 'found' | 'hint' | 'guess') => ({ move, t: 0, cell: 0, thinkMs, unstuck, wayOn: null, elimination: false, digits: 1 });
    const moments = [moment(1, 90_000, 'guess'), moment(3, 80_000, 'found'), moment(0, 70_000, 'hint'), moment(4, 40_000, 'found')];
    const stuck = { count: 4, eliminations: 0, longest: moments[0], moments };
    const all = tipsOf({ tips: [tip(3, 11)], otherTips: [tip(1, 10), tip(0, 12)], stuck });
    expect(all.map((t) => t.move)).toEqual([1, 3, 0]);
    const shown = stuckMoments(moves, all, moments);
    expect(shown.map((s) => [s.unstuck, s.tip?.move ?? null])).toEqual([['guess', 1], ['found', 3], ['hint', 0], ['found', null]]);
    // An older API sends only those the player found.
    expect(tipsOf({ tips: [tip(3, 11)], stuck: undefined })).toHaveLength(1);
    expect(tipsOf({ tips: null, otherTips: null, stuck })).toEqual([]);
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
    // Moved on past what their notes already showed.
    expect(tipText(9, { move: 3, sameCell: true, easier: false, step, then: [], skipped: 1 }, move).move).toBe('With what your notes already showed, it was the next move: Box 5 has one place left for a 7.');
    expect(tipText(9, { move: 3, sameCell: false, easier: false, step, then: [], skipped: 1 }, move).move).toBe('With what your notes already showed, a way on was: Box 5 has one place left for a 7.');
  });

  it('words a tip, and its board to try, by how the stuck moment ended', () => {
    const step = { ...placement(40, 7), text: 'Box 5 has one place left for a 7.' };
    const tip = { move: 0, sameCell: false, easier: false, step, then: [] };
    const found = moves[3];
    const hinted = mv(121_000, 40, 7, 'HIDDEN_SINGLE_BOX', 60_000, { hintSteps: 2 });
    const wrong = moves[1];
    expect(tryText(tip, found)).toBe('Your board just before that 4. Find a digit a single places.');
    expect(tryText(tip, hinted)).toBe("Your board from before the hint. Now it's your turn: find a digit a single places.");
    expect(tryText({ step: elimination(notes) }, wrong)).toBe('Your board just before that 9 went in, with the candidates as they could have been. Find an X-Wing.');

    expect(tipText(9, tip, hinted).lead).toBe('You spent 1:00 before your 7 in row 5, column 5, and 2 hint steps got you going.');
    // Never "the easiest move on the board" of a digit it took a hint to find.
    expect(tipText(9, { ...tip, sameCell: true }, hinted).move).toBe('A way on then was this very digit: Box 5 has one place left for a 7.');
    expect(tipText(9, tip, hinted).move).toBe('A way on then: Box 5 has one place left for a 7.');

    expect(tipText(9, tip, wrong).lead).toBe('You spent 1:00 before a 9 in row 1, column 3: not its digit, though the board still allowed it (a guess, or a misread).');
    expect(tipText(9, tip, wrong).move).toBe('A way on then: Box 5 has one place left for a 7.');
    expect(tipText(9, { ...tip, step: { ...step, cell: wrong.cell } }, wrong).move).toBe('A way on then was in that same cell: Box 5 has one place left for a 7.');
    expect(tipText(9, { ...tip, step: { ...step, cell: wrong.cell }, skipped: 1 }, wrong).move).toBe('With what your notes already showed, a way on was in that same cell: Box 5 has one place left for a 7.');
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
