import { useEffect, useMemo, useState } from 'react';
import type { DailyPuzzles } from '../api/client';
import { useLoad, type Load } from '../api/useLoad';
import { localDate } from '../game/daily';
import { loadDailies } from '../storage/storage';
import { fetchTodaysDailies, keepTomorrowsDailies } from './dailies';

/** How often an open page checks whether the player's date has changed. */
const DATE_CHECK_MS = 60_000;

/**
 * Loads today's daily puzzles on mount, and again when the player's local date changes while the
 * page is open (left open past midnight), so it never keeps showing yesterday's. `retry` loads
 * them again.
 *
 * Dailies this browser already has (from an earlier visit, or fetched the day before) show right
 * away, and stay if the API can't be reached; the fetched ones replace them when they arrive. On a
 * cold start that's several seconds sooner, as the CDN often doesn't have the day's dailies.
 */
export function useDaily(): { state: Load<DailyPuzzles>; retry: () => void } {
  const [today, setToday] = useState(() => localDate(new Date()));

  useEffect(() => {
    // Setting the same date again changes nothing, so this only re-renders at midnight.
    const check = () => setToday(localDate(new Date()));
    const timer = setInterval(check, DATE_CHECK_MS);
    // A sleeping laptop or a background tab can skip the timer; check on coming back too.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Keyed by the date, so yesterday's puzzles give way to the loading state until today's arrive.
  const { state, reload } = useLoad(today, (signal) => fetchTodaysDailies(today, signal));
  const saved = useMemo(() => loadDailies(today), [today]);

  // After today's have arrived, so it never competes with them for a starting API.
  const arrived = state.status === 'loaded';
  useEffect(() => {
    if (arrived) void keepTomorrowsDailies(new Date());
  }, [arrived, today]);

  return { state: !arrived && saved ? { status: 'loaded', value: saved } : state, retry: reload };
}
