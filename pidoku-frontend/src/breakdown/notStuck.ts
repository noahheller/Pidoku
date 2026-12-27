import { fetchBreakdown, type PuzzleBreakdown, type SolveLogBody } from '../api/client';
import { loadNotStuck, saveNotStuck, type NotStuck } from '../storage/storage';
import { compareBody } from './breakdown';

/**
 * The moves of a solve the player says they weren't stuck before ("I wasn't stuck"), between this
 * browser and their account. A supporter's kept solve keeps them, so every device agrees; this
 * browser remembers them too (storage/storage.ts), for a solve the account doesn't have.
 *
 * Only changes are sent, each until the account has it: the moves marked here and those taken back.
 * Never the whole list, which would undo what another device said that this one hasn't seen.
 */

/** Counts what's been said in this tab: an answer to a request from before the last of it can't settle it. */
let said = 0;

/** The breakdown (see `fetchBreakdown`), leaving out the moments the player said they weren't stuck at, here or on another device. */
export async function fetchMarkedBreakdown(shareCode: string, signal?: AbortSignal, log: SolveLogBody | null = null): Promise<PuzzleBreakdown> {
  const word = loadNotStuck(shareCode);
  const asOf = said;
  const answer = await fetchBreakdown(shareCode, signal, compareBody(log, word));
  if (word && word.times.some((t) => !word.add.includes(t)) && answer.yours && !answer.yours.kept) {
    // The account had them, but not (any more) for this solve: a later solve took its place, or the
    // player is no longer a supporter. They're this browser's to say again.
    const again = { ...word, add: word.times };
    saveNotStuck(shareCode, again);
    return fetchBreakdown(shareCode, signal, compareBody(log, again));
  }
  settle(shareCode, asOf, answer);
  return answer;
}

/** The player wasn't stuck before the move at `t`. See {@link tell}. */
export function markNotStuck(shareCode: string, t: number, log: SolveLogBody | null): Promise<PuzzleBreakdown> {
  return tell(shareCode, log, ({ times, add, back }) => ({ times: [...without(times, [t]), t], add: [...without(add, [t]), t], back: without(back, [t]) }));
}

/** They take back saying so of the moves at `taken`. See {@link tell}. */
export function takeBackNotStuck(shareCode: string, taken: readonly number[], log: SolveLogBody | null): Promise<PuzzleBreakdown> {
  return tell(shareCode, log, ({ times, add, back }) => ({ times: without(times, taken), add: without(add, taken), back: [...without(back, taken), ...taken] }));
}

const without = (times: readonly number[], taken: readonly number[]) => times.filter((t) => !taken.includes(t));

/** One request at a time, so that what was said last arrives last. */
let telling: Promise<unknown> = Promise.resolve();

/**
 * Says something new. Remembered here first, so it's sent again with the next breakdown if it can't
 * be now.
 *
 * @param log this browser's log of the solve, when that's the one it's about; null for the account's
 */
function tell(shareCode: string, log: SolveLogBody | null, change: (word: NotStuck) => NotStuck): Promise<PuzzleBreakdown> {
  const word = change(loadNotStuck(shareCode) ?? { times: [], add: [], back: [] });
  saveNotStuck(shareCode, word);
  said++;
  const told = telling.then(async () => {
    // Everything unsent by now, with what's been said since; this alone where storage is off.
    const unsent = loadNotStuck(shareCode) ?? word;
    const asOf = said;
    const answer = await fetchBreakdown(shareCode, undefined, compareBody(log, unsent));
    settle(shareCode, asOf, answer);
    return answer;
  });
  telling = told.catch(() => {});
  return told;
}

/** Takes in what the answer says, unless the player has said more since the request (`asOf`): that's still to be sent. */
function settle(shareCode: string, asOf: number, { yours }: PuzzleBreakdown): void {
  if (asOf !== said || !yours?.notStuck || yours.kept === undefined) return;
  // A solve the account doesn't keep: they stay this browser's to say, and there's nothing there to take back.
  saveNotStuck(shareCode, { times: yours.notStuck, add: yours.kept ? [] : yours.notStuck, back: [] });
}
