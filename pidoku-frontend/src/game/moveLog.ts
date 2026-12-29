import { EMPTY } from './rules';

/**
 * A solve as it happened, kept in this browser (see storage/solveHistory.ts): every digit written or
 * erased, every change to the notes, and every hint step, on the game clock (so pauses don't
 * count). The breakdown's "Your solve" sets it against how the engine solves the puzzle. The digits
 * and hint times go to the server (`placementsOf`), which keeps them for supporters; the breakdown
 * page sends the notes too (`logBody`), which are used for that answer and never kept (only when
 * notes were filled in across the board is, for supporters).
 *
 * Events come from comparing one board with the next, so undo, redo, erase and auto notes need no
 * special handling: whatever changed is what's logged.
 */

/** A digit written into a cell (value 0: erased). */
export const DIGIT = 0;
/** A cell's notes changed (value: the new mask, bit 1 << digit). */
export const NOTES = 1;
/** Hint steps taken (value: steps so far). */
export const HINT = 2;
/** A daily restarted: its board cleared, its clock carrying on. */
export const RESTART = 3;
/** A digit that arrived from another device, not written here (value as for DIGIT). */
export const SYNC_DIGIT = 4;
/** Notes that arrived from another device (value as for NOTES). */
export const SYNC_NOTES = 5;

/** `[t, cell, kind, value]`: t is the game clock in ms; cell is -1 for HINT and RESTART. */
export type LogEvent = [t: number, cell: number, kind: number, value: number];

/** Past this many events, notes stop being logged (digits carry on): a log stays under about 50 KB. */
export const MAX_EVENTS = 3000;
/** Past this, nothing more is logged at all. */
export const HARD_MAX_EVENTS = MAX_EVENTS + 1000;

export interface MoveLog {
  events: LogEvent[];
  /** Notes stopped being logged at MAX_EVENTS. */
  notesTruncated: boolean;
  /** Part of the solve happened on another device (or before logging began), so it isn't all here. */
  partial: boolean;
}

export function emptyLog(): MoveLog {
  return { events: [], notesTruncated: false, partial: false };
}

export interface Board {
  values: readonly number[];
  notes: readonly number[];
}

/** What changed between two boards, at game time `t`. `synced`: it came from another device. */
export function diffEvents(prev: Board, next: Board, t: number, synced = false): LogEvent[] {
  const events: LogEvent[] = [];
  for (let i = 0; i < next.values.length; i++) {
    if (prev.values[i] !== next.values[i]) events.push([t, i, synced ? SYNC_DIGIT : DIGIT, next.values[i]]);
    if (prev.notes[i] !== next.notes[i]) events.push([t, i, synced ? SYNC_NOTES : NOTES, next.notes[i]]);
  }
  return events;
}

/** The log with `events` added, within the caps: notes go first, then everything. */
export function appendEvents(log: MoveLog, events: readonly LogEvent[]): MoveLog {
  if (events.length === 0) return log;
  const added: LogEvent[] = [];
  let { notesTruncated } = log;
  let partial = log.partial;
  for (const event of events) {
    const count = log.events.length + added.length;
    if (count >= HARD_MAX_EVENTS) break;
    const isNotes = event[2] === NOTES || event[2] === SYNC_NOTES;
    if (isNotes && count >= MAX_EVENTS) {
      notesTruncated = true;
      continue;
    }
    if (event[2] === SYNC_DIGIT || event[2] === SYNC_NOTES) partial = true;
    added.push(event);
  }
  return { events: [...log.events, ...added], notesTruncated, partial };
}

/** The hint event for a change in hint steps, if there was one. */
export function hintEvent(prevHints: number, nextHints: number, t: number): LogEvent | null {
  return nextHints > prevHints ? [t, -1, HINT, nextHints] : null;
}

/**
 * The cell of a placement that marks where the clock picked up again: after play that isn't in the
 * log (on another device, or before logging began) or a restart. The next digit's think is timed
 * from it rather than from the digit before. Mirrors the engine's `SolveComparison.Placement.RESUMED`.
 */
export const RESUMED = -1;
/** The most placements and hint steps the server takes (pidoku-api's SolveLog.MAX_PLACEMENTS and MAX_HINTS); a longer log isn't sent. */
export const MAX_SENT_PLACEMENTS = 400;
export const MAX_SENT_HINTS = 300;

/**
 * What the server is sent (and keeps for a supporter): the digits written and erased, where the
 * clock resumed (`[t, RESUMED, 0]`), and when hint steps were taken. Both empty when the log is
 * longer than the server takes: it would only be dropped there.
 */
export function placementsOf(events: readonly LogEvent[]): { placements: [number, number, number][]; hints: number[] } {
  const placements: [number, number, number][] = [];
  const hints: number[] = [];
  let hintsSoFar = 0;
  // Never backward: a board loaded from another device can bring an earlier clock with it.
  let latest = 0;
  for (const [at, cell, kind, value] of events) {
    const resumed = kind === SYNC_DIGIT || kind === SYNC_NOTES || kind === RESTART;
    if (kind !== DIGIT && kind !== HINT && !resumed) continue;
    const t = Math.max(latest, at);
    latest = t;
    if (resumed) {
      // Only the latest of several in a row counts.
      const last = placements.at(-1);
      if (last?.[1] === RESUMED) last[0] = t;
      else placements.push([t, RESUMED, 0]);
    } else if (kind === DIGIT) placements.push([t, cell, value]);
    else {
      for (let n = hintsSoFar; n < value; n++) hints.push(t);
      hintsSoFar = Math.max(hintsSoFar, value);
    }
  }
  if (placements.length > MAX_SENT_PLACEMENTS || hints.length > MAX_SENT_HINTS) return { placements: [], hints: [] };
  return { placements, hints };
}

/** The board at game time `t` (every event up to and including it), from the puzzle's givens. */
export function boardAt(events: readonly LogEvent[], givens: readonly number[], t: number): { values: number[]; notes: number[] } {
  const values = [...givens];
  const notes = givens.map(() => 0);
  for (const [at, cell, kind, value] of events) {
    if (at > t) break;
    if (kind === DIGIT || kind === SYNC_DIGIT) values[cell] = value;
    else if (kind === NOTES || kind === SYNC_NOTES) notes[cell] = value;
  }
  return { values, notes };
}

/** The board after every event: where a resumed log picks up. */
export function lastBoard(events: readonly LogEvent[], givens: readonly number[]): { values: number[]; notes: number[] } {
  return boardAt(events, givens, Infinity);
}

/** Whether a board is just the givens (nothing played yet). */
export function isUntouched(board: Board, givens: readonly number[]): boolean {
  return board.values.every((v, i) => v === givens[i]) && board.notes.every((n, i) => n === 0 || givens[i] !== EMPTY);
}
