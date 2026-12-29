import { useEffect, useState } from 'react';
import { existingAccount } from '../api/auth';
import { sendPendingCompletions } from '../api/completions';
import { hasAccount } from '../storage/account';
import { isOldHost, moveDecision, movedUrl, readMoved, type Moved } from './domainMove';
import { setMovedWithoutGoogle } from './storage';

/** The move from pidoku.web.app to pidoku.com: the parts outside the screens in MoveScreen.tsx. */

/** How this page was reached from the old address, taken from the URL by `takeMoveArrival`. */
let arrival: Moved | null = null;

/**
 * Before the app renders: sends a browser with no account on the old address straight on to
 * pidoku.com (it has nothing to lose, and Firebase doesn't even need to load), and on any address takes the
 * `moved` marker off the URL, so the router never sees it and a reload or copied link doesn't repeat it.
 *
 * @returns true when leaving for pidoku.com, so nothing else needs to start
 */
export function takeMoveArrival(): boolean {
  if (isOldHost(location.hostname) && !hasAccount()) {
    location.replace(movedUrl(location, 'moved'));
    return true;
  }
  const { moved, search } = readMoved(location.search);
  if (moved) {
    arrival = moved;
    if (moved === 'skip') setMovedWithoutGoogle(true);
    history.replaceState(history.state, '', location.pathname + search + location.hash);
  }
  return false;
}

/** On to the same page on pidoku.com. */
export function leave(how: Moved): void {
  location.replace(movedUrl(location, how));
}

/** Waits for unsent solves to go, but not for long: they're in the account, not lost, either way. */
export async function flushThenLeave(how: Moved): Promise<void> {
  await Promise.race([sendPendingCompletions().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 3000))]);
  leave(how);
}

/**
 * On the old address: `ask` once this browser turns out to hold an anonymous player, who must then
 * see `MoveScreen` instead of the app. Anyone else is sent on to pidoku.com. Elsewhere always `none`.
 */
export function useDomainMove(): 'none' | 'ask' {
  const [state, setState] = useState<'none' | 'ask'>('none');
  useEffect(() => {
    if (!isOldHost(location.hostname)) return;
    let canceled = false;
    void existingAccount().then((account) => {
      if (canceled) return;
      if (moveDecision(account) === 'ask') setState('ask');
      else void flushThenLeave('moved');
    });
    return () => {
      canceled = true;
    };
  }, []);
  return state;
}

/** How this page was reached from the old address, until the banner about it is done with. */
export function arrivedFrom(): Moved | null {
  return arrival;
}

export function forgetArrival(): void {
  arrival = null;
}
