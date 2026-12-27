import { read, remove, write } from '../storage/local';

const MOVED_WITHOUT_GOOGLE_KEY = 'pidoku:moved-without-google';

/**
 * Whether the player gave up their progress on pidoku.web.app rather than sign in with Google
 * (see app/MoveScreen.tsx): pidoku.com then keeps offering the way back until they sign in.
 */
export function movedWithoutGoogle(): boolean {
  return read<boolean>(MOVED_WITHOUT_GOOGLE_KEY) === true;
}

export function setMovedWithoutGoogle(moved: boolean): void {
  if (moved) write(MOVED_WITHOUT_GOOGLE_KEY, true);
  else remove(MOVED_WITHOUT_GOOGLE_KEY);
}
