/**
 * Pidoku moved from pidoku.web.app to pidoku.com. Firebase keeps each site's sign-in separately,
 * so an anonymous account on the old address can't follow the player: only a Google account can.
 * The old addresses therefore send players on to pidoku.com once nothing would be lost (no account,
 * or a Google one), and hold an anonymous player until they sign in with Google or deliberately
 * give their progress up (see components/DomainMove.tsx).
 */

export const NEW_ORIGIN = 'https://pidoku.com';
export const OLD_ORIGIN = 'https://pidoku.web.app';

/** Addresses the site used to be served from (Firebase Hosting serves both, forever). */
const OLD_HOSTS: readonly string[] = ['pidoku.web.app', 'pidoku.firebaseapp.com'];

/** How the player arrived at pidoku.com: `moved` after the redirect, `skip` having given up their progress. */
export type Moved = 'moved' | 'skip';

const MOVED_PARAM = 'moved';

export function isOldHost(hostname: string): boolean {
  return OLD_HOSTS.includes(hostname.toLowerCase());
}

/** The same page on pidoku.com, marked with how the player got there. */
export function movedUrl(location: { pathname: string; search: string; hash: string }, how: Moved): string {
  const params = new URLSearchParams(location.search);
  params.set(MOVED_PARAM, how === 'skip' ? 'skip' : '1');
  return `${NEW_ORIGIN}${location.pathname}?${params.toString()}${location.hash}`;
}

/** How the player arrived (null if not from the old address), and the search string without the marker. */
export function readMoved(search: string): { moved: Moved | null; search: string } {
  const params = new URLSearchParams(search);
  const value = params.get(MOVED_PARAM);
  if (value === null) return { moved: null, search };
  params.delete(MOVED_PARAM);
  const rest = params.toString();
  return { moved: value === 'skip' ? 'skip' : 'moved', search: rest ? `?${rest}` : '' };
}

/**
 * What the old address does with a player, from the account this browser has (null for none):
 * send them on when there's nothing to lose, or hold them until they sign in with Google.
 */
export function moveDecision(account: { isAnonymous: boolean } | null): 'redirect' | 'ask' {
  return account?.isAnonymous ? 'ask' : 'redirect';
}

/** What the player must type to give up their progress, so it can't happen by a slip of the finger. */
export const SKIP_PHRASE = 'start over';

export function isSkipConfirmed(typed: string): boolean {
  return typed.trim().toLowerCase().replace(/\s+/g, ' ') === SKIP_PHRASE;
}
