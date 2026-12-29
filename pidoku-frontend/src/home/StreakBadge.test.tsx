// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchStreak } from '../player/api';
import { forgetPlayer } from '../player/forgetPlayer';
import { saveStreak } from '../player/storage';
import { markHasAccount } from '../storage/account';
import { StreakBadge } from './StreakBadge';

vi.mock('../player/api', async (original) => ({ ...(await original<typeof import('../player/api')>()), fetchStreak: vi.fn() }));

const kept = (asOf: string) => saveStreak({ current: 4, best: 9, solvedToday: true, asOf });
const serverSays = (current: number, solvedToday = true) => vi.mocked(fetchStreak).mockResolvedValue({ current, best: 40, solvedToday });

/** Opens the home screen. Returns what the badge says before and after the server has answered. */
async function open(): Promise<[atOnce: string, answered: string]> {
  const { container } = render(<StreakBadge />);
  const atOnce = container.textContent!;
  await act(async () => {});
  return [atOnce, container.textContent!];
}

beforeEach(() => {
  // Only the date is faked: promises and React's own timers run as they do.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('the streak on the home screen', () => {
  it("is the kept one at once if it's from today, then the server's", async () => {
    kept('2026-12-26');
    serverSays(5);
    expect(await open()).toEqual(['4-day streak', '5-day streak']);
  });

  it("isn't yesterday's, which may be over", async () => {
    kept('2026-12-25');
    serverSays(5, false);
    expect(await open()).toEqual(['', '5-day streak· solve one today to keep it']);
  });

  it('is there after signing in to a Google account that already had a player', async () => {
    markHasAccount();
    kept('2026-12-26');
    forgetPlayer();
    serverSays(40);
    expect(await open()).toEqual(['', '40-day streak']);
  });

  it("isn't asked for by a first-time visitor, whom that would sign in", async () => {
    expect(await open()).toEqual(['', '']);
    expect(fetchStreak).not.toHaveBeenCalled();
  });

  it("isn't shown to a player without one", async () => {
    markHasAccount();
    serverSays(0, false);
    expect(await open()).toEqual(['', '']);
  });
});
