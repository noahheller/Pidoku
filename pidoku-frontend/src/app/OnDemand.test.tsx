// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnDemand } from './OnDemand';
import { PageBoundary } from './PageBoundary';

const Stats = ({ name }: { name: string }) => <h1>{name}'s stats</h1>;

/** A page that loads as `load` says, on an address of its own, with a link to it and one that works. */
function open(load: () => Promise<ComponentType<{ name: string }>>, loaded: ComponentType<{ name: string }> | null = null) {
  const page = { load: async () => (loaded = await load()), loaded: () => loaded };
  render(
    <MemoryRouter initialEntries={['/stats']}>
      <Link to="/stats">Stats</Link>
      <Link to="/friends">Friends</Link>
      <PageBoundary>
        <Routes>
          <Route path="/" element={<p>Home</p>} />
          <Route path="/stats" element={<OnDemand page={page} props={{ name: 'Ada' }} />} />
          <Route path="/friends" element={<p>Your friends</p>} />
        </Routes>
      </PageBoundary>
    </MemoryRouter>,
  );
}
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done))));
const go = async (link: string) => {
  fireEvent.click(screen.getByRole('link', { name: link }));
  await settle();
};
const FAILED = "Couldn't load this page. Check your connection and try again.";

beforeEach(() => {
  // No connection, so a page that doesn't load isn't worth reloading the app for (loadPage.test.ts).
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  // React also logs what a boundary catches.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a page on demand', () => {
  it('shows a spinner until it has loaded', async () => {
    open(async () => Stats);
    expect(screen.getByRole('status').textContent).toContain('Loading…');
    await settle();
    expect(screen.getByRole('heading').textContent).toBe("Ada's stats");
  });

  it('is there right away when its file has loaded before', () => {
    const load = vi.fn();
    open(load, Stats);
    expect(screen.getByRole('heading').textContent).toBe("Ada's stats");
    expect(load).not.toHaveBeenCalled();
  });

  it("says so when it didn't load, and tries again on Retry", async () => {
    open(vi.fn<() => Promise<typeof Stats>>().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Stats));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await settle();
    expect(screen.getByRole('heading').textContent).toBe("Ada's stats");
  });

  it('leaves the other pages working, and tries again when opened again', async () => {
    open(vi.fn<() => Promise<typeof Stats>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Stats));
    await settle();
    await go('Friends');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Your friends')).toBeTruthy();
    await go('Stats');
    expect(screen.getByRole('heading').textContent).toBe("Ada's stats");
  });

  it('that breaks shows a message and a way home, not a blank screen', async () => {
    open(async () => () => {
      throw new Error('a bug');
    });
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong on this page.');
    await go("Go to today's puzzles");
    expect(screen.getByText('Home')).toBeTruthy();
  });
});
