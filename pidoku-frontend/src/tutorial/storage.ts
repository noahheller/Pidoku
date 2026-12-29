import { hasAccount } from '../storage/account';
import { read, write } from '../storage/local';
import { hasAnyProgress } from '../storage/progress';

const TUTORIAL_SEEN_KEY = 'pidoku:tutorial-seen';

/**
 * Whether this browser has seen the tutorial (or skipped it), so it isn't shown before every first
 * puzzle. A browser that played before the tutorial existed counts as having seen it.
 */
export function isTutorialSeen(): boolean {
  return read<boolean>(TUTORIAL_SEEN_KEY) === true || hasAccount() || hasAnyProgress();
}

export function markTutorialSeen(): void {
  write(TUTORIAL_SEEN_KEY, true);
}
