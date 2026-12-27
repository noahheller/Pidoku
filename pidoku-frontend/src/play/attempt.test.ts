import { describe, expect, it } from 'vitest';
import { attempt } from '../api/testApi';
import { almostSolved, FIRST, givens } from '../board/testBoard';
import { newGame, toSaved } from '../game/game';
import { DIGIT, emptyLog, type LogEvent } from '../game/moveLog';
import { recordedAs, solveOf, waitsForStart } from './attempt';

describe('waitsForStart', () => {
  const daily = almostSolved({ dailyDate: '2026-12-26' });
  const challenge = { name: 'Ada', elapsedMs: 90_000, penaltyMs: 0, friend: true };

  it('is for a daily or a challenge, not any other puzzle', () => {
    expect(waitsForStart(daily, null, null)).toBe(true);
    expect(waitsForStart(almostSolved(), challenge, null)).toBe(true);
    expect(waitsForStart(almostSolved(), null, null)).toBe(false);
  });

  it('is over once the puzzle is under way', () => {
    const saved = toSaved(newGame(daily));
    expect(waitsForStart(daily, null, saved)).toBe(false);
    expect(waitsForStart(almostSolved(), challenge, saved)).toBe(false);
  });
});

describe('solveOf', () => {
  const game = { ...newGame(almostSolved()), values: [...givens], mistakes: 2, autoNotesUsed: true };

  it('has the grid, and the digits when the game was logged', () => {
    const events: LogEvent[] = [[1_500, FIRST, DIGIT, 6]];
    expect(solveOf(game, { ...emptyLog(), events })).toEqual({ grid: givens, mistakes: 2, autoNotesUsed: true, placements: [[1_500, FIRST, 6]], hints: [] });
    expect(solveOf(game, null)).toEqual({ grid: givens, mistakes: 2, autoNotesUsed: true });
  });
});

describe('recordedAs', () => {
  const recorded = (times: { activeMs: number | null; elapsedMs: number | null }) => recordedAs({ status: 'recorded', attempt: attempt({ ...times, late: true }) }, 3_000);

  it("goes by the game's timer as the server kept it, then the server's own, then the one on screen", () => {
    expect(recorded({ activeMs: 4_000, elapsedMs: 9_000 })).toEqual({ status: 'recorded', elapsedMs: 4_000, late: true });
    expect(recorded({ activeMs: null, elapsedMs: 9_000 })).toMatchObject({ elapsedMs: 9_000 });
    expect(recorded({ activeMs: null, elapsedMs: null })).toMatchObject({ elapsedMs: 3_000 });
  });

  it("promises to send it later only when it's kept for that", () => {
    expect(recordedAs({ status: 'queued' }, 3_000)).toEqual({ status: 'unsent' });
    expect(recordedAs({ status: 'rejected' }, 3_000)).toEqual({ status: 'unrecorded', reason: 'rejected' });
    expect(recordedAs({ status: 'not-started' }, 3_000)).toEqual({ status: 'unrecorded', reason: 'not-started' });
  });
});
