import { useLoad } from '../api/useLoad';
import { localDate } from '../game/daily';
import { fetchStreak } from './api';
import { saveStreak, type CachedStreak } from './storage';

/**
 * The player's streak as of today, once the server has said, and kept in this browser for next
 * time (`loadStreak`). Null until then, and when it can't be reached: a streak is a nice extra, so
 * nothing says it's missing. Only asked for while `wanted`, as asking signs a new player in.
 *
 * @param signIns how many times the player has signed in on this page: each may make them another player,
 *        so the streak is asked for again
 */
export function useStreak(wanted: boolean, signIns = 0): CachedStreak | null {
  const { state } = useLoad(wanted ? `streak/${signIns}` : null, async (signal) => {
    const now = new Date();
    const streak = { ...(await fetchStreak(signal, now)), asOf: localDate(now) };
    saveStreak(streak);
    return streak;
  });
  return state.status === 'loaded' ? state.value : null;
}
