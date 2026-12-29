import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/http';
import { useAction } from '../api/useAction';
import type { GameState } from '../game/game';
import type { Hint } from '../game/hints';
import { loadHint, saveHint, type SavedHint } from '../storage/progress';
import { FIX_MISTAKES_FIRST, hasMistake, isActedOn, visibleHint, visibleNotice, type HintNotice } from './hintState';

export interface Hints {
  /** The step to show beside the board. */
  hint: Hint | null;
  /** Shown instead of it: why the last tap on Hint gave nothing. The hint is back once this goes. */
  notice: string | null;
  /** One is on its way. */
  busy: boolean;
  /** For the Hint button: asks for the next step. */
  request: () => void;
  /** Closes the hint or notice being shown. */
  close: () => void;
  /** Forgets both, and any on its way, for a board being started over. */
  clear: () => void;
}

interface HintsOptions {
  state: GameState;
  /**
   * Gets the next step for this board from the server, which works it out and charges for it. `signal` is
   * aborted if the board is started over first.
   */
  ask: (board: { values: number[]; notes: number[] }, signal: AbortSignal) => Promise<Hint>;
  /** One came: its totals go on the game. */
  onHint: (hint: Hint) => void;
  /** The puzzle to keep the hint under in this browser, so it's still there after leaving and coming back. */
  saveAs?: string;
}

/** A game's hints, a step at a time: when one can be asked for, and which to show (see hintState.ts). */
export function useHints({ state, ask, onHint, saveAs }: HintsOptions): Hints {
  const { values, notes, completed } = state;
  const [given, setGiven] = useState<SavedHint | null>(() => (saveAs === undefined ? null : loadHint(saveAs)));
  // Kept apart from the hint, so the one the player was following survives it.
  const [notice, setNotice] = useState<HintNotice | null>(null);
  const { busy, run } = useAction();
  const asking = useRef<AbortController | null>(null);

  if (given && isActedOn(given, state)) setGiven(null);

  useEffect(() => {
    if (saveAs !== undefined) saveHint(saveAs, completed ? null : given);
  }, [saveAs, given, completed]);

  const request = () => {
    if (completed) return;
    if (hasMistake(state)) {
      setNotice({ values, message: FIX_MISTAKES_FIRST });
      return;
    }
    const { signal } = (asking.current = new AbortController());
    run(() =>
      ask({ values, notes }, signal).then(
        (hint) => {
          if (signal.aborted) return;
          onHint(hint);
          setGiven({ values, hint });
          setNotice(null);
        },
        (e: unknown) => {
          if (!signal.aborted) setNotice({ values, message: errorMessage(e) });
        },
      ),
    );
  };

  const shownNotice = visibleNotice(notice, state);
  const close = () => (shownNotice === null ? setGiven(null) : setNotice(null));
  const clear = useCallback(() => {
    asking.current?.abort();
    setGiven(null);
    setNotice(null);
  }, []);

  return { hint: visibleHint(given, state), notice: shownNotice, busy, request, close, clear };
}
