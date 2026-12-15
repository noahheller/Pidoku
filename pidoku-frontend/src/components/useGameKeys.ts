import { useEffect } from 'react';
import type { GameAction } from '../game/game';
import { actionForKey } from '../game/keys';
import type { Rules } from '../game/rules';

/** Plays the keyboard's moves while `active`, except while typing into a field. */
export function useGameKeys(rules: Rules, active: boolean, play: (action: GameAction) => void) {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const action = actionForKey(event, rules);
      if (action) {
        event.preventDefault();
        play(action);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rules, active, play]);
}

/** A hint, and the board it was asked for. */
