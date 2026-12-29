import { describe, expect, it } from 'vitest';
import { DIGIT, NOTES, type LogEvent } from '../game/moveLog';
import { compareBody, logBody } from './solveLog';

describe('logBody', () => {
  it('sends nothing for a log without digits', () => {
    expect(logBody(null)).toBeNull();
    expect(logBody({ events: [[1, 2, NOTES, 4]] })).toBeNull();
    expect(logBody({ events: [[1, 2, DIGIT, 4]] })).toEqual({ placements: [[1, 2, 4]], hints: [] });
  });

  it('sends the notes along when asked, and only when the log has them all', () => {
    const events: LogEvent[] = [[5, 3, NOTES, 6], [3, 4, NOTES, 2], [8, 2, DIGIT, 4]];
    // On the clock the digits go on: never backward.
    expect(logBody({ events, notesTruncated: false }, true)).toEqual({ placements: [[8, 2, 4]], hints: [], notes: [[5, 3, 6], [5, 4, 2]] });
    expect(logBody({ events, notesTruncated: true }, true)).toEqual({ placements: [[8, 2, 4]], hints: [] });
    expect(logBody({ events, notesTruncated: false })).toEqual({ placements: [[8, 2, 4]], hints: [] });
    // No notes taken is worth saying: it isn't the same as not knowing.
    expect(logBody({ events: [[8, 2, DIGIT, 4]], notesTruncated: false }, true)).toEqual({ placements: [[8, 2, 4]], hints: [], notes: [] });
    expect(logBody({ events: [[8, 2, DIGIT, 4]] }, true)).toEqual({ placements: [[8, 2, 4]], hints: [] });
  });
});

describe('compareBody', () => {
  it("sends what the player said they weren't stuck at, with the log or without one", () => {
    const body = { placements: [[1, 2, 4]] as [number, number, number][], hints: [] };
    expect(compareBody(body, null)).toBe(body);
    expect(compareBody(body, { add: [], back: [] })).toBe(body);
    expect(compareBody(body, { add: [1], back: [] })).toEqual({ ...body, notStuck: [1] });
    expect(compareBody(null, null)).toBeNull();
    // Taken back, which has to be said too.
    expect(compareBody(null, { add: [], back: [3] })).toEqual({ takenBack: [3] });
    expect(compareBody(null, { add: [5, 9], back: [3] })).toEqual({ notStuck: [5, 9], takenBack: [3] });
  });
});
