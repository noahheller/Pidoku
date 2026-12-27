import { isMistake, type GameState } from '../game/game';
import { hintUsed, type Hint } from '../game/hints';
import type { SavedHint } from '../storage/progress';

/** What a tap on Hint shows, and for how long. {@link useHints} keeps it for a game. */

/** Why a tap on Hint gave nothing, and the board it was tapped on. */
export interface HintNotice {
  values: number[];
  message: string;
}

export const FIX_MISTAKES_FIRST = 'Fix the red digits first: a hint works from what’s on the board.';

export function hasMistake(state: GameState): boolean {
  return state.values.some((_, i) => isMistake(state, i));
}

/** A right digit has gone into the cells the hint points at, so it's done with, even if that digit is undone. */
export function isActedOn({ hint, values }: SavedHint, state: GameState): boolean {
  const { solution } = state.puzzle;
  return solution !== null && hintUsed(state.rules, hint, values, state.values, solution);
}

/** The hint stays up while the player works on it: a wrong digit only hides it until it's fixed. */
export function visibleHint(given: SavedHint | null, state: GameState): Hint | null {
  return given && !state.completed && !hasMistake(state) ? given.hint : null;
}

/** A notice is about the digits as they were, so it goes as soon as one changes. */
export function visibleNotice(notice: HintNotice | null, state: GameState): string | null {
  return notice && !state.completed && notice.values === state.values ? notice.message : null;
}
