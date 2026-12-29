import { NOTES, placementsOf, RESUMED, SYNC_NOTES, type LogEvent, type MoveLog } from '../game/moveLog';
import type { CompareBody, SolveLogBody } from './api';

/** What's sent of the player's own solve, to be set against the solver's. */

/**
 * What's sent of a logged solve: its digits and hint times, and with `withNotes` its notes too, so
 * the breakdown judges each digit on the board the player had (they're used for that answer and
 * not kept). Notes go only when the log has them all: an empty list says the player took none, and
 * leaving them out that we can't tell. Null when there's nothing to send.
 */
export function logBody(log: Pick<MoveLog, 'events'> & Partial<Pick<MoveLog, 'notesTruncated'>> | null, withNotes = false): SolveLogBody | null {
  if (!log) return null;
  const body = placementsOf(log.events);
  if (!body.placements.some(([, cell]) => cell !== RESUMED)) return null;
  if (!withNotes || log.notesTruncated !== false) return body;
  return { ...body, notes: notesOf(log.events) };
}

/** Every change to the notes, `[t, cell, mask]`, on the clock the digits are sent on (never backward). */
function notesOf(events: readonly LogEvent[]): [number, number, number][] {
  const notes: [number, number, number][] = [];
  let latest = 0;
  for (const [at, cell, kind, value] of events) {
    latest = Math.max(latest, at);
    if (kind === NOTES || kind === SYNC_NOTES) notes.push([latest, cell, value]);
  }
  return notes;
}

/**
 * What the breakdown is sent: the log (if any), and what the player's account may not have yet of
 * the moves they weren't stuck before (`add`) and those they took back (`back`). Null with none of them.
 */
export function compareBody(log: SolveLogBody | null, word: { add: readonly number[]; back: readonly number[] } | null): CompareBody | null {
  if (!word || word.add.length + word.back.length === 0) return log;
  return { ...log, ...(word.add.length > 0 && { notStuck: [...word.add] }), ...(word.back.length > 0 && { takenBack: [...word.back] }) };
}
