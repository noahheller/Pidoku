import { read, write } from '../storage/local';

const PRACTICE_INTRO_SEEN_KEY = 'pidoku:practice-intro-seen';

/** Whether this browser has been through practice's "Reading the board", so it stops being pushed. */
export function isPracticeIntroSeen(): boolean {
  return read<boolean>(PRACTICE_INTRO_SEEN_KEY) === true;
}

export function markPracticeIntroSeen(): void {
  write(PRACTICE_INTRO_SEEN_KEY, true);
}
