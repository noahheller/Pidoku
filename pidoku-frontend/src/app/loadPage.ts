/** Noted in this tab while it reloads for a page. A reload forgets everything else. */
const RELOADED_KEY = 'pidoku:reloaded-for-page';

/** A page's file that didn't load. */
export class PageLoadError extends Error {
  constructor(cause: unknown) {
    super("Couldn't load this page. Check your connection and try again.", { cause });
    this.name = 'PageLoadError';
  }
}

/**
 * Loads a page's file. After a deploy, a tab left open asks for files that are gone: reloading gets the new
 * app, which knows their new names. That's tried once, and only when the site answers: offline, it would swap
 * the app for the browser's error page.
 *
 * Vite's `vite:preloadError` event isn't used for this: it's also sent when the sign-in code doesn't load,
 * and that's no reason to reload a page someone is playing on.
 *
 * @throws PageLoadError when it didn't load, and reloading wouldn't help or already didn't
 */
export async function loadPage<T>(load: () => Promise<T>): Promise<T> {
  const { pathname } = location;
  try {
    const page = await load();
    forgetReload();
    return page;
  } catch (e) {
    // Not once the player has gone to another page, which may well be a game.
    if (!(await siteAnswers()) || location.pathname !== pathname || !noteReload()) throw new PageLoadError(e);
    location.reload();
    // Still loading, until the reload takes over.
    return new Promise<never>(() => {});
  }
}

/** Lets the next page that doesn't load reload the app again. */
export function forgetReload(): void {
  try {
    sessionStorage.removeItem(RELOADED_KEY);
  } catch {
    // Storage disabled: there was no note.
  }
}

/** Notes that the app reloads now. False if it already has, or if the note can't be kept: it could then reload forever. */
function noteReload(): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_KEY) !== null) return false;
    sessionStorage.setItem(RELOADED_KEY, 'true');
    return true;
  } catch {
    return false;
  }
}

/** Whether a reload would get an answer. */
async function siteAnswers(): Promise<boolean> {
  try {
    return (await fetch(location.href, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10_000) })).ok;
  } catch {
    return false;
  }
}
