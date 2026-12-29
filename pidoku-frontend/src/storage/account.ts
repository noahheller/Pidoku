import { read, write } from './local';

const HAS_ACCOUNT_KEY = 'pidoku:has-account';
/** Saved by player/storage.ts. It's here because {@link hasAccount} looks for it too. */
export const STREAK_KEY = 'pidoku:streak';

/**
 * Whether this browser has signed in before, so it has an account worth sending a token for. Lets
 * the home screen ask for friends' numbers and the streak without loading the Firebase SDK, or
 * creating an account, for a first-time visitor. Players from before this flag existed have a cached streak.
 */
export function hasAccount(): boolean {
  return read<boolean>(HAS_ACCOUNT_KEY) === true || read(STREAK_KEY) !== null;
}

export function markHasAccount(): void {
  write(HAS_ACCOUNT_KEY, true);
}
