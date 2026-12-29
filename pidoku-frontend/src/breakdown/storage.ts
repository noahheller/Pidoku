import { read, remove, removeAll, write } from '../storage/local';

const BREAKDOWN_ALL_STEPS_KEY = 'pidoku:breakdown-all-steps';
const NOT_STUCK_PREFIX = 'pidoku:not-stuck:';
const notStuckKey = (shareCode: string) => `${NOT_STUCK_PREFIX}${shareCode.toUpperCase()}` as const;

/** Whether a puzzle's breakdown last showed every step rather than only the key ones. Off unless turned on. */
export function loadBreakdownAllSteps(): boolean {
  return read<boolean>(BREAKDOWN_ALL_STEPS_KEY) === true;
}

export function saveBreakdownAllSteps(all: boolean): void {
  write(BREAKDOWN_ALL_STEPS_KEY, all);
}

/** What the player has said about where they weren't stuck in a puzzle's solve (see breakdown/notStuck.ts), by the moves' times on the game clock. */
export interface NotStuck {
  /** All of the moves they weren't stuck before, as far as this browser knows. */
  times: number[];
  /** Of those, the ones their account may not have yet. */
  add: number[];
  /** Ones they took back that their account may still have. */
  back: number[];
}

/** What this browser has of it; null when nothing was said here. */
export function loadNotStuck(shareCode: string): NotStuck | null {
  const saved = read<unknown>(notStuckKey(shareCode));
  const numbers = (value: unknown) => (Array.isArray(value) ? value.filter((t): t is number => typeof t === 'number') : []);
  // Just the times, before accounts kept them.
  if (Array.isArray(saved)) return { times: numbers(saved), add: numbers(saved), back: [] };
  const { times, add, back } = (saved ?? {}) as { times?: unknown; add?: unknown; back?: unknown };
  return Array.isArray(times) ? { times: numbers(times), add: numbers(add), back: numbers(back) } : null;
}

export function saveNotStuck(shareCode: string, word: NotStuck): void {
  if (word.times.length + word.add.length + word.back.length === 0) remove(notStuckKey(shareCode));
  else write(notStuckKey(shareCode), word);
}

/** Forgets where the player said they weren't stuck, in every puzzle: with the record of their solves, on signing out. */
export function clearNotStuck(): void {
  removeAll(NOT_STUCK_PREFIX);
}
