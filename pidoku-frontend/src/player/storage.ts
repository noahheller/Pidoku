import type { Cosmetics } from '../game/cosmetics';
import { STREAK_KEY } from '../storage/account';
import { read, remove, write } from '../storage/local';
import type { Streak } from './api';

const NAME_PROMPT_DISMISSED_KEY = 'pidoku:name-prompt-dismissed';
const GOOGLE_PROMPT_DISMISSED_KEY = 'pidoku:google-prompt-dismissed';
const COSMETICS_KEY = 'pidoku:cosmetics';
const SUPPORTER_KEY = 'pidoku:supporter';

/**
 * The streak as last fetched, shown on the home screen while it's fetched again, with the
 * player's local date when it was fetched (YYYY-MM-DD).
 */
export type CachedStreak = Streak & { asOf: string };

export function loadStreak(): CachedStreak | null {
  return read<CachedStreak>(STREAK_KEY);
}

export function saveStreak(streak: CachedStreak): void {
  write(STREAK_KEY, streak);
}

/** Whether the player chose not to pick a display name when asked. */
export function isNamePromptDismissed(): boolean {
  return read<boolean>(NAME_PROMPT_DISMISSED_KEY) === true;
}

export function dismissNamePrompt(): void {
  write(NAME_PROMPT_DISMISSED_KEY, true);
}

/** Whether the player chose not to sign in with Google when it was suggested under a result. */
export function isGooglePromptDismissed(): boolean {
  return read<boolean>(GOOGLE_PROMPT_DISMISSED_KEY) === true;
}

export function dismissGooglePrompt(): void {
  write(GOOGLE_PROMPT_DISMISSED_KEY, true);
}

/** The player's theme, ink, digit style and celebration, as saved (see game/cosmetics.ts). */
export function loadCosmetics(): unknown {
  return read<unknown>(COSMETICS_KEY);
}

export function saveCosmetics(cosmetics: Cosmetics): void {
  write(COSMETICS_KEY, cosmetics);
}

/**
 * Whether the player had a supporter badge when the API last said: so a supporter's theme shows
 * right away, and offline, without waiting for `/api/players/me`.
 */
export function loadSupporterFlag(): boolean {
  return read<boolean>(SUPPORTER_KEY) === true;
}

export function saveSupporterFlag(supporter: boolean): void {
  write(SUPPORTER_KEY, supporter);
}

/**
 * Forgets what belongs to the player rather than to this browser, after switching to another
 * account: its streak, whether it said no to picking a name, and whether it's a supporter.
 *
 * The record of how puzzles were solved here (solveHistory) stays: after a Google sign-in that
 * switches accounts, the anonymous player's games are moved into the Google one, so those solves
 * are still this player's. Signing out clears it (see AccountPage), as does deleting the account.
 */
export function clearPlayerCaches(): void {
  for (const key of [STREAK_KEY, NAME_PROMPT_DISMISSED_KEY, GOOGLE_PROMPT_DISMISSED_KEY, SUPPORTER_KEY] as const) remove(key);
}
