import { describe, expect, it } from 'vitest';
import type { YourMove } from './api';
import { diagnoseMistake, doubledSlips, mistakeText } from './mistakes';
import { guess, mv, slip } from './testBreakdown';

describe('wrong digits', () => {
  it('says why a digit was wrong, and how long it stayed', () => {
    const solve = [mv(1_000, 0, 4, 'HIDDEN_SINGLE_BOX', 1_000), mv(10_000, 5, 4, 'NAKED_SINGLE', 9_000, { correct: false, mistake: slip('row', 0) }), mv(20_000, 6, 9, 'HIDDEN_SINGLE_BOX', 10_000), mv(30_000, 7, 2, 'HIDDEN_SINGLE_BOX', 10_000), mv(50_000, 5, 0, null, 20_000)];
    const slipped = diagnoseMistake(solve, 1);
    expect(slipped).toEqual({ why: 'slip', clash: { type: 'row', index: 0 }, againstNotes: false, stayedMs: 40_000, digitsWhile: 2 });
    expect(mistakeText(9, 4, slipped)).toBe('Row 1 already had its 4: a slip. It stayed 0:40, through 2 more digits.');
    // A 1 or 5 is a slip only once both are in; one never fixed in the log doesn't say how long it stayed.
    expect(mistakeText(9, 5, diagnoseMistake([mv(3_000, 18, 5, 'NAKED_SINGLE', 1_000, { correct: false, mistake: slip('column', 0) })], 0))).toBe('Column 1 already had both its 5s: a slip.');
    const only = (mistake: YourMove['mistake']) => mistakeText(9, 9, diagnoseMistake([mv(5_000, 40, 9, 'NAKED_SINGLE', 5_000, { correct: false, mistake })], 0));
    expect(only(guess)).toBe('The digits on the board still allowed a 9 here: a guess, or a misread.');
    expect(only({ why: 'guess', clash: null, againstNotes: true })).toBe('Your own notes had ruled a 9 out here: a guess, or a misread.');
    // No telling (or an API that doesn't say): nothing of why, only how long it stayed.
    expect(only({ why: 'unknown', clash: null, againstNotes: false })).toBe('');
    expect(only(undefined)).toBe('');
    expect(mistakeText(9, 9, { why: 'unknown', clash: null, againstNotes: false, stayedMs: 5_000, digitsWhile: 0 })).toBe('You fixed it 0:05 later, before writing another digit.');
  });

  it('counts the slips with a 1 or 5 where both were in', () => {
    const solve = [mv(1, 0, 5, null, 1, { correct: false }), mv(2, 1, 4, null, 1, { correct: false }), mv(3, 2, 1, null, 1, { correct: false })];
    const row = { type: 'row' as const, index: 0 };
    expect(doubledSlips(9, solve, new Map([[0, { clash: row }], [1, { clash: row }], [2, { clash: null }]]))).toBe(1);
  });
});
