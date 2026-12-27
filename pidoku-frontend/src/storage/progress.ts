import type { SavedProgress } from '../game/game';
import type { Hint } from '../game/hints';
import { hasAny, read, remove, write } from './local';

/** What this browser has of each puzzle, by its id: the board, its recorded result, and the hint on screen. */

const PROGRESS_PREFIX = 'pidoku:progress:';
const progressKey = (puzzleId: string) => `${PROGRESS_PREFIX}${puzzleId}` as const;
const resultKey = (puzzleId: string) => `pidoku:result:${puzzleId}` as const;
const hintKey = (puzzleId: string) => `pidoku:hint:${puzzleId}` as const;

export function loadProgress(puzzleId: string): SavedProgress | null {
  return read<SavedProgress>(progressKey(puzzleId));
}

export function saveProgress(puzzleId: string, progress: SavedProgress): void {
  write(progressKey(puzzleId), progress);
}

export function clearProgress(puzzleId: string): void {
  remove(progressKey(puzzleId));
}

/** Whether any puzzle has been played in this browser. */
export function hasAnyProgress(): boolean {
  return hasAny(PROGRESS_PREFIX);
}

/** A solve as the server recorded it, kept so reopening a solved puzzle shows the recorded time. */
export interface RecordedResult {
  elapsedMs: number;
  late: boolean;
}

export function loadResult(puzzleId: string): RecordedResult | null {
  return read<RecordedResult>(resultKey(puzzleId));
}

export function saveResult(puzzleId: string, result: RecordedResult): void {
  write(resultKey(puzzleId), result);
}

export function clearResult(puzzleId: string): void {
  remove(resultKey(puzzleId));
}

/** The hint on screen and the board it was given for, kept so it's still there after leaving the puzzle. */
export interface SavedHint {
  values: number[];
  hint: Hint;
}

export function loadHint(puzzleId: string): SavedHint | null {
  return read<SavedHint>(hintKey(puzzleId));
}

/** Saves the hint on screen, or forgets it (null). */
export function saveHint(puzzleId: string, hint: SavedHint | null): void {
  if (hint) write(hintKey(puzzleId), hint);
  else remove(hintKey(puzzleId));
}
