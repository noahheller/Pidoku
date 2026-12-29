import type { Difficulty } from '../game/difficulty';
import { capitalize } from '../game/format';
import type { PuzzleDef } from '../game/puzzleFile';
import { ApiError, request } from './http';

/** A puzzle as the API sends it (pidoku-api's PuzzleResponse). */
export interface ApiPuzzle {
  id: number;
  shareCode: string;
  difficulty: Difficulty;
  size: number;
  givens: number[];
  solution: number[];
  clueCount: number;
  score: number;
  dependency: number;
  hardestStrategy: string;
  /** The date (YYYY-MM-DD) the puzzle is the daily for, or null if it isn't a daily. */
  dailyDate: string | null;
}

export interface DailyPuzzles {
  /** The date these are the dailies for (the player's local date), as YYYY-MM-DD. */
  date: string;
  /** One per daily difficulty, easiest first. */
  puzzles: PuzzleDef[];
}

/**
 * One date's daily puzzles (YYYY-MM-DD): everyone gets the same puzzles for the same calendar
 * date. The API only serves dates that are today somewhere in the world, so this is for the
 * player's own date (see useDaily), or a daily opened around midnight.
 */
export async function fetchDailyOn(date: string, signal?: AbortSignal): Promise<DailyPuzzles> {
  // No ID token here: the response is the same for everyone and comes from the CDN's cache.
  const body = await request<{ date: string; puzzles: ApiPuzzle[] }>(`/api/puzzles/daily/${encodeURIComponent(date)}`, { signal }, "Today's puzzles aren't ready yet. Try again in a little while.");
  // dailyDate comes with each puzzle, but the response's date is the same thing.
  return { date: body.date, puzzles: body.puzzles.map((p) => toPuzzleDef({ ...p, dailyDate: p.dailyDate ?? body.date })) };
}

/** The puzzle behind a share link (/p/{shareCode}). */
export async function fetchByShareCode(shareCode: string, signal?: AbortSignal): Promise<PuzzleDef> {
  const body = await request<ApiPuzzle>(`/api/puzzles/${encodeURIComponent(shareCode)}`, { signal });
  return toPuzzleDef(body);
}

/** Converts an API puzzle into the game's PuzzleDef, named e.g. "Daily Hard" or "Hard". */
export function toPuzzleDef(puzzle: ApiPuzzle, name = `${puzzle.dailyDate ? 'Daily ' : ''}${capitalize(puzzle.difficulty)}`): PuzzleDef {
  const cells = puzzle.size * puzzle.size;
  if (puzzle.givens?.length !== cells || puzzle.solution?.length !== cells) {
    throw new ApiError('The server sent a puzzle in an unexpected format.', null);
  }
  return {
    // Share codes are unique and stable, so saved progress finds the puzzle again.
    id: `api-${puzzle.shareCode}`,
    apiId: puzzle.id,
    shareCode: puzzle.shareCode,
    dailyDate: puzzle.dailyDate ?? undefined,
    name,
    difficulty: capitalize(puzzle.difficulty),
    size: puzzle.size,
    givens: puzzle.givens,
    solution: puzzle.solution,
    score: puzzle.score,
    hardestStrategy: puzzle.hardestStrategy,
    dependency: puzzle.dependency,
  };
}
