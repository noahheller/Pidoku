// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentAccount } from '../api/auth';
import { settle } from '../board/testBoard';
import { GooglePrompt } from './GooglePrompt';

vi.mock('../api/auth', async (original) => ({ ...(await original<typeof import('../api/auth')>()), currentAccount: vi.fn() }));

/** The prompt under a result, once it knows whether the player has an account. */
const show = async (props: { ranked: boolean; streak: number }) => {
  cleanup();
  render(<GooglePrompt {...props} onSignedIn={vi.fn()} />);
  await settle();
};
const asks = () => screen.queryByRole('button', { name: 'Not now' }) !== null;
const notNow = () => fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(currentAccount).mockResolvedValue({ isAnonymous: true, email: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('GooglePrompt', () => {
  it('asks again after every ranked solve', async () => {
    await show({ ranked: true, streak: 0 });
    notNow();
    expect(asks()).toBe(false);
    await show({ ranked: true, streak: 0 });
    expect(asks()).toBe(true);
  });

  it('asks about a streak worth keeping until the player says no', async () => {
    await show({ ranked: false, streak: 2 });
    expect(asks()).toBe(false);
    await show({ ranked: false, streak: 3 });
    notNow();
    await show({ ranked: false, streak: 4 });
    expect(asks()).toBe(false);
  });

  it("doesn't ask a player who has a Google account", async () => {
    vi.mocked(currentAccount).mockResolvedValue({ isAnonymous: false, email: null });
    await show({ ranked: true, streak: 5 });
    expect(asks()).toBe(false);
  });
});
