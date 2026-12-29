/**
 * Measures how long the board has been on screen. Leaderboards rank this time, so it's the difference
 * between two readings of `now` rather than a count of timer ticks, which browsers delay and throttle.
 * `now` is passed in, like the API's Clock, so a test decides what time it is.
 */
export interface GameClock {
  /** Counts from now. */
  start: () => void;
  /** The time since it started or was last asked, in ms. 0 while it's stopped. */
  take: () => number;
  /** Stops counting, and says how much there was left to take. */
  stop: () => number;
}

export function gameClock(now: () => number): GameClock {
  /** When the time not taken yet began, or null while stopped. */
  let from: number | null = null;
  const take = () => {
    if (from === null) return 0;
    const at = now();
    const ms = Math.max(0, at - from);
    from = at;
    return ms;
  };
  return {
    start: () => {
      from = now();
    },
    take,
    stop: () => {
      const ms = take();
      from = null;
      return ms;
    },
  };
}
