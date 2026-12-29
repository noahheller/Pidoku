import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPractice } from './lazyPages';
import { forgetReload, loadPage, PageLoadError } from './loadPage';

/** Whether the site answers when asked. A fetch fails when there's no connection. */
let online: boolean;
let tab: Map<string, string>;
const reload = vi.fn();

const page = () => Promise.resolve('the page');
const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
/** Waits as long as a load that goes nowhere would take: one that reloads the app never settles. */
const settled = (load: Promise<unknown>) => Promise.race([load, new Promise((done) => setTimeout(done, 20, 'still loading'))]);

beforeEach(() => {
  online = true;
  tab = new Map();
  vi.stubGlobal('location', { href: 'https://pidoku.com/me/stats', pathname: '/me/stats', reload });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => void tab.set(key, value),
    removeItem: (key: string) => void tab.delete(key),
  });
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (!online) throw new TypeError('Failed to fetch');
    return new Response(null, { status: 200 });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('loadPage', () => {
  it('gives the page, without asking the site anything', async () => {
    expect(await loadPage(page)).toBe('the page');
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the app for a file that is gone after a deploy, still loading meanwhile', async () => {
    expect(await settled(loadPage(gone))).toBe('still loading');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once, never in a loop: if the file is still missing after that, it fails', async () => {
    await settled(loadPage(gone));
    for (let i = 0; i < 3; i++) await expect(loadPage(gone)).rejects.toThrow(PageLoadError);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('may reload again once a page has loaded, for the next deploy, or when the player asks to retry', async () => {
    await settled(loadPage(gone));
    await loadPage(page);
    await settled(loadPage(gone));
    expect(reload).toHaveBeenCalledTimes(2);
    forgetReload();
    await settled(loadPage(gone));
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it('may reload again once practice has loaded ahead of the app, as main.tsx does when the reload was for it', async () => {
    await settled(loadPage(gone));
    await loadPractice();
    await settled(loadPage(gone));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("doesn't reload offline, which would swap the app for the browser's error page", async () => {
    online = false;
    await expect(loadPage(gone)).rejects.toThrow("Couldn't load this page. Check your connection and try again.");
    expect(reload).not.toHaveBeenCalled();
    // Nor does it count as the one reload.
    online = true;
    await settled(loadPage(gone));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload once the player has gone to another page", async () => {
    const load = loadPage(gone);
    location.pathname = '/p/89TU533C';
    await expect(load).rejects.toThrow(PageLoadError);
    expect(reload).not.toHaveBeenCalled();
  });

  it("doesn't reload when it can't note that it has", async () => {
    vi.stubGlobal('sessionStorage', undefined);
    await expect(loadPage(gone)).rejects.toThrow(PageLoadError);
    expect(reload).not.toHaveBeenCalled();
    expect(await loadPage(page)).toBe('the page');
  });
});
