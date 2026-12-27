import type { DailyPuzzles } from '../api/puzzles';
import type { PuzzleDef } from '../game/puzzleFile';
import { read, write } from '../storage/local';

const CUSTOM_PUZZLES_KEY = 'pidoku:custom-puzzles';
const DAILIES_KEY = 'pidoku:dailies';

/**
 * The puzzles played in this browser, oldest first: the Recent list when signed out (see
 * home/recent.ts). Kept under its old key ("Your puzzles"), so the puzzles played before it was
 * renamed are still there.
 */
export function loadRecentPuzzles(): PuzzleDef[] {
  const puzzles = read<PuzzleDef[]>(CUSTOM_PUZZLES_KEY);
  return Array.isArray(puzzles) ? puzzles : [];
}

export function saveRecentPuzzles(puzzles: PuzzleDef[]): void {
  write(CUSTOM_PUZZLES_KEY, puzzles);
}

function savedDailies(): DailyPuzzles[] {
  const saved = read<DailyPuzzles[]>(DAILIES_KEY);
  if (!Array.isArray(saved)) return [];
  return saved.filter((d) => typeof d?.date === 'string' && Array.isArray(d.puzzles) && d.puzzles.length > 0 && d.puzzles.every((p) => Array.isArray(p?.givens)));
}

/** A date's dailies as this browser last fetched them (see home/dailies.ts), or null if it hasn't. */
export function loadDailies(date: string): DailyPuzzles | null {
  return savedDailies().find((d) => d.date === date) ?? null;
}

/** Keeps a date's dailies, and forgets those from before `today`. */
export function saveDailies(dailies: DailyPuzzles, today: string): void {
  write(DAILIES_KEY, [...savedDailies().filter((d) => d.date !== dailies.date && d.date >= today), dailies]);
}
