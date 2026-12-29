import { describe, expect, it } from 'vitest';
import { DIGIT, NOTES, type LogEvent } from '../game/moveLog';
import { adjacentMoment, momentsOf, moveCaption, moveKindOf, replayBoard } from './replay';
import { solutionOf } from './steps';
import { breakdown, moves, mv, placement } from './testBreakdown';

describe('the replay', () => {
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

  it('describes a move for the replay', () => {
    expect(moveCaption(9, moves[3])).toBe('You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first.');
    expect(moveCaption(9, moves[1])).toContain('not this cell\'s digit. What the board needed then was a naked pair.');
    expect(moveCaption(9, moves[2])).toBe('You erased row 1, column 3.');
    expect(moveCaption(9, mv(10_000, 4, 6, 'NAKED_SINGLE', 30_000, { hintSteps: 2 }))).toBe(
      'You wrote a 6 in row 1, column 5 after 0:30, with 2 hint steps. It needed a naked single.',
    );
    expect(moveCaption(9, moves[1], { why: 'guess', clash: null, againstNotes: false, stayedMs: 5_000, digitsWhile: 0 })).toBe(
      "You wrote a 9 in row 1, column 3 after 1:00: not this cell's digit. The digits on the board still allowed a 9 here: a guess, or a misread. You fixed it 0:05 later, before writing another digit. What the board needed then was a naked pair.",
    );
    // No telling why it was wrong: nothing said of it.
    expect(moveCaption(9, moves[1], { why: 'unknown', clash: null, againstNotes: false, stayedMs: null, digitsWhile: 0 })).toBe(moveCaption(9, moves[1]));
    // A notes pass in the think says so.
    expect(moveCaption(9, moves[3], null, 90_000)).toBe('You wrote a 4 in row 1, column 3 after 2:00 (1:30 of it filling in notes). It needed an X-Wing first.');
    expect(moveCaption(9, { ...moves[3], check: { credited: [], unshown: 'X_WING', tried: null } })).toBe(
      "You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. Your notes didn't show it yet: a good guess, or worked out in your head.",
    );
    expect(moveCaption(9, { ...moves[3], check: { credited: [], unshown: 'X_WING', tried: 9 } })).toBe(
      'You wrote a 4 in row 1, column 3 after 2:00. It needed an X-Wing first. You tried a 9 here first, so it may have been a guess.',
    );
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
});
