import { fetchStreak } from '../api/client';
import { useLoad } from '../api/useLoad';
import { localDate } from '../game/daily';
import { saveStreak, type CachedStreak } from '../storage/storage';

/**
 * The player's streak as of today, once the server has said, and kept in this browser for next
 * time (`loadStreak`). Null until then, and when it can't be reached: a streak is a nice extra, so
 * nothing says it's missing. Only asked for while `wanted`, as asking signs a new player in.
 */
export function useStreak(wanted: boolean): CachedStreak | null {
  const { state } = useLoad(wanted ? 'streak' : null, async (signal) => {
    const now = new Date();
    const streak = { ...(await fetchStreak(signal, now)), asOf: localDate(now) };
    saveStreak(streak);
    return streak;
  });
  return state.status === 'loaded' ? state.value : null;
}
