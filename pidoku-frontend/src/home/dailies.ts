import { fetchDailyOn, type DailyPuzzles } from '../api/client';
import { localDate } from '../game/daily';
import { DAILY_DIFFICULTIES } from '../game/difficulty';
import { loadDailies, saveDailies } from '../storage/storage';

/** How far ahead of UTC the first time zone to reach each date is: the API serves a date from then on. */
const EARLIEST_ZONE_MS = 14 * 60 * 60 * 1000;

/**
 * Fetches today's dailies (`today` is the player's date) and keeps them in this browser, so the
 * next visit can show them without waiting for the network, or for a sleeping API to start.
 */
export async function fetchTodaysDailies(today: string, signal?: AbortSignal): Promise<DailyPuzzles> {
  const dailies = await fetchDailyOn(today, signal);
  keep(dailies, today);
  return dailies;
}

/**
 * Keeps tomorrow's dailies too, once the API serves them, so a player's first visit of the day has
 * them right away. Asks only if this browser doesn't have them yet. Nobody is waiting for it, so
 * failures don't matter: tomorrow's visit fetches them as usual.
 */
export async function keepTomorrowsDailies(now: Date): Promise<void> {
  const tomorrow = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if (now.getTime() < Date.parse(`${tomorrow}T00:00:00Z`) - EARLIEST_ZONE_MS || loadDailies(tomorrow)) return;
  try {
    keep(await fetchDailyOn(tomorrow), localDate(now));
  } catch {
    // Tomorrow's visit fetches them.
  }
}

/** Only a full set is kept: the API sends a partial one while a date's dailies are still being made. */
function keep(dailies: DailyPuzzles, today: string): void {
  if (dailies.puzzles.length >= DAILY_DIFFICULTIES.length) saveDailies(dailies, today);
}
