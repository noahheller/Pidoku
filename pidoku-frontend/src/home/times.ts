import type { SavedProgress } from '../game/game';
import { penaltyMs, rankedMs } from '../game/penalties';
import type { PuzzleDef } from '../game/puzzleFile';
import { loadResult } from '../storage/progress';
import type { YourSolve } from './api';

/** A game's time and what's added to it for mistakes and hints, kept apart as the game shows them. */
export interface GameTime {
  elapsedMs: number;
  penaltyMs: number;
}

/** The time of a game saved in this browser: a solve's as the server recorded it, when it has. */
export function localTime(puzzle: PuzzleDef, progress: SavedProgress): GameTime {
  const result = progress.completed ? loadResult(puzzle.id) : null;
  return {
    elapsedMs: result?.elapsedMs ?? progress.elapsedMs,
    // Only puzzles from the API are ranked, so only they get a penalty (as in the game).
    penaltyMs: puzzle.apiId !== undefined ? penaltyMs(progress.mistakes, progress.hintPenaltyMs ?? 0) : 0,
  };
}

/**
 * The time a card shows for a solved puzzle: the one the leaderboards rank, penalties included, so
 * it can be compared with the fastest time beside it. From this browser's solve, or else the
 * player's solve on another device. Null when it isn't solved.
 */
export function solvedMs(puzzle: PuzzleDef, progress: SavedProgress | null, yours: YourSolve | null | undefined): number | null {
  if (progress?.completed) return rankedMs(localTime(puzzle, progress));
  if (yours) return rankedMs({ elapsedMs: yours.elapsedMs, penaltyMs: penaltyMs(yours.mistakes, yours.hintPenaltyMs) });
  return null;
}
