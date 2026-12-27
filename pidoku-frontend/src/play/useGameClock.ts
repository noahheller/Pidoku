import { useCallback, useEffect, useState } from 'react';
import { gameClock } from './gameClock';

/** How often the time on screen is brought up to date. The time itself doesn't depend on it. */
const REFRESH_MS = 1000;

interface GameClockOptions {
  /** The board is on screen and the puzzle unfinished. */
  running: boolean;
  /** Adds time to the game. Must stay the same between renders, as must `onStop`. */
  addTime: (ms: number) => void;
  /** The clock stopped for good (the player left the game, or solved it) with this much not added yet. */
  onStop: (ms: number) => void;
}

/**
 * Runs the game's clock (gameClock.ts) while the board is on screen: hiding the tab or leaving the game (the
 * back button, or any other navigation) pauses it.
 *
 * @returns adds the time up to now: called before every move, so a solve's time ends at its last digit
 */
export function useGameClock({ running, addTime, onStop }: GameClockOptions): () => void {
  const [clock] = useState(() => gameClock(() => performance.now()));

  const flush = useCallback(() => {
    const ms = clock.take();
    if (ms > 0) addTime(ms);
  }, [clock, addTime]);

  useEffect(() => {
    if (!running) return;
    const startIfVisible = () => {
      if (document.visibilityState === 'visible') clock.start();
      else clock.stop();
    };
    const onVisibility = () => {
      flush();
      startIfVisible();
    };
    startIfVisible();
    const timer = setInterval(flush, REFRESH_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      const ms = clock.stop();
      if (ms > 0) onStop(ms);
    };
  }, [running, clock, flush, onStop]);

  return flush;
}
