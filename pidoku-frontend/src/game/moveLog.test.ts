import { describe, expect, it } from 'vitest';
import solveLogSource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/solvelog/SolveLog.java?raw';
import solveComparisonSource from '../../../pidoku-engine/src/main/java/dev/noahheller/pidokuengine/comparison/SolveComparison.java?raw';
import { appendEvents, boardAt, diffEvents, DIGIT, emptyLog, HARD_MAX_EVENTS, HINT, hintEvent, isUntouched, MAX_EVENTS, MAX_SENT_HINTS, MAX_SENT_PLACEMENTS, NOTES, placementsOf, RESTART, RESUMED, SYNC_DIGIT, SYNC_NOTES, type LogEvent } from './moveLog';

const givens = [3, 0, 0, 1];
const blank = { values: givens, notes: [0, 0, 0, 0] };

describe('what the server takes', () => {
  it('matches SolveLog, and the marker matches the engine', () => {
    expect(solveLogSource).toContain(`int MAX_PLACEMENTS = ${MAX_SENT_PLACEMENTS};`);
    expect(solveLogSource).toContain(`int MAX_HINTS = ${MAX_SENT_HINTS};`);
    expect(solveComparisonSource).toContain(`int RESUMED = ${RESUMED};`);
  });
});

describe('diffEvents', () => {
  it('logs each changed digit and note mask', () => {
    const next = { values: [3, 5, 0, 1], notes: [0, 0, 0b110, 0] };
    expect(diffEvents(blank, next, 1200)).toEqual([
      [1200, 1, DIGIT, 5],
      [1200, 2, NOTES, 0b110],
    ]);
  });

  it('logs an undo as the change it makes, an erase as digit 0', () => {
    const placed = { values: [3, 5, 0, 1], notes: [0, 0, 0, 0] };
    expect(diffEvents(placed, blank, 2000)).toEqual([[2000, 1, DIGIT, 0]]);
  });

  it('marks a board from another device as synced', () => {
    expect(diffEvents(blank, { values: [3, 5, 0, 1], notes: [0, 0, 0, 0] }, 0, true)).toEqual([[0, 1, SYNC_DIGIT, 5]]);
  });

  it('finds nothing when only the clock moved', () => {
    expect(diffEvents(blank, { values: [...givens], notes: [0, 0, 0, 0] }, 999)).toEqual([]);
  });
});

describe('appendEvents', () => {
  it('stops logging notes past the cap but keeps the digits', () => {
    const full = { ...emptyLog(), events: Array.from({ length: MAX_EVENTS }, (_, i): LogEvent => [i, 1, NOTES, i]) };
    const after = appendEvents(full, [
      [MAX_EVENTS, 1, NOTES, 2],
      [MAX_EVENTS, 1, DIGIT, 5],
    ]);
    expect(after.events.at(-1)).toEqual([MAX_EVENTS, 1, DIGIT, 5]);
    expect(after.events).toHaveLength(MAX_EVENTS + 1);
    expect(after.notesTruncated).toBe(true);
  });

  it('stops altogether at the hard cap', () => {
    const full = { ...emptyLog(), events: Array.from({ length: HARD_MAX_EVENTS }, (_, i): LogEvent => [i, 1, DIGIT, 5]) };
    expect(appendEvents(full, [[HARD_MAX_EVENTS, 1, DIGIT, 0]]).events).toHaveLength(HARD_MAX_EVENTS);
  });

  it('marks the log partial once something synced arrives', () => {
    expect(appendEvents(emptyLog(), [[0, 1, DIGIT, 5]]).partial).toBe(false);
    expect(appendEvents(emptyLog(), [[0, 1, SYNC_DIGIT, 5]]).partial).toBe(true);
  });
});

describe('placementsOf', () => {
  it('sends the digits and the time of each hint step, not notes or synced digits', () => {
    const events: LogEvent[] = [
      [100, 2, NOTES, 0b10],
      [200, 1, SYNC_DIGIT, 5],
      [300, 1, DIGIT, 4],
      [400, -1, HINT, 2],
      [500, 1, DIGIT, 0],
      [600, -1, HINT, 3],
    ];
    expect(placementsOf(events)).toEqual({ placements: [[200, RESUMED, 0], [300, 1, 4], [500, 1, 0]], hints: [400, 400, 600] });
  });

  it('marks where the clock resumed after a sync or restart, once for several in a row', () => {
    const events: LogEvent[] = [
      [1000, 1, DIGIT, 4],
      [90_000, 2, SYNC_DIGIT, 5],
      [90_000, 2, SYNC_NOTES, 0],
      [95_000, -1, RESTART, 0],
      [99_000, 2, DIGIT, 5],
    ];
    expect(placementsOf(events).placements).toEqual([[1000, 1, 4], [95_000, RESUMED, 0], [99_000, 2, 5]]);
  });

  it("sends nothing when the log is longer than the server takes", () => {
    const events: LogEvent[] = Array.from({ length: MAX_SENT_PLACEMENTS + 1 }, (_, i) => [i, 1, DIGIT, i % 2 ? 4 : 0]);
    expect(placementsOf(events)).toEqual({ placements: [], hints: [] });
    expect(placementsOf(events.slice(1)).placements).toHaveLength(MAX_SENT_PLACEMENTS);
  });

  it('never lets time run backward', () => {
    expect(placementsOf([[900, 1, DIGIT, 5], [400, 2, DIGIT, 4]]).placements).toEqual([[900, 1, 5], [900, 2, 4]]);
  });
});

describe('boardAt', () => {
  const events: LogEvent[] = [
    [100, 1, NOTES, 0b100000],
    [200, 1, DIGIT, 5],
    [300, 2, DIGIT, 4],
  ];

  it('replays the events up to the time', () => {
    expect(boardAt(events, givens, 0)).toEqual(blank);
    expect(boardAt(events, givens, 250)).toEqual({ values: [3, 5, 0, 1], notes: [0, 0b100000, 0, 0] });
    expect(boardAt(events, givens, Infinity).values).toEqual([3, 5, 4, 1]);
  });
});

describe('hintEvent', () => {
  it('only when more hint steps were taken', () => {
    expect(hintEvent(1, 2, 50)).toEqual([50, -1, HINT, 2]);
    expect(hintEvent(2, 0, 50)).toBeNull();
  });
});

describe('isUntouched', () => {
  it('is the givens with no notes', () => {
    expect(isUntouched(blank, givens)).toBe(true);
    expect(isUntouched({ values: givens, notes: [0, 1, 0, 0] }, givens)).toBe(false);
    expect(isUntouched({ values: [3, 5, 0, 1], notes: [0, 0, 0, 0] }, givens)).toBe(false);
  });
});
