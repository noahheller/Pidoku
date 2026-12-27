// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchStreak } from '../api/client';
import { loadStreak, saveStreak } from '../storage/storage';
import { useStreak } from './useStreak';

vi.mock('../api/client', async (original) => ({ ...(await original<typeof import('../api/client')>()), fetchStreak: vi.fn() }));

const yesterday = { current: 4, best: 9, solvedToday: true, asOf: '2026-12-25' };

beforeEach(() => {
  // Only the date is faked: promises and React's own timers run as they do.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
  saveStreak(yesterday);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

const render = async (wanted: boolean) => {
  const hook = renderHook((props: { wanted: boolean }) => useStreak(props.wanted), { initialProps: { wanted } });
  await act(async () => {});
  return hook;
};

describe('useStreak', () => {
  it("is the server's answer for the player's own date, kept in this browser with that date", async () => {
    vi.mocked(fetchStreak).mockResolvedValue({ current: 5, best: 9, solvedToday: true });
    const { result } = await render(true);
    const today = { current: 5, best: 9, solvedToday: true, asOf: '2026-12-26' };
    expect(result.current).toEqual(today);
    expect(loadStreak()).toEqual(today);
  });

  it("isn't asked for until it's wanted", async () => {
    vi.mocked(fetchStreak).mockResolvedValue({ current: 5, best: 9, solvedToday: true });
    const { result, rerender } = await render(false);
    expect(result.current).toBeNull();
    expect(fetchStreak).not.toHaveBeenCalled();
    await act(async () => rerender({ wanted: true }));
    expect(result.current?.current).toBe(5);
  });

  it('leaves the kept one alone when the server cannot be reached', async () => {
    vi.mocked(fetchStreak).mockRejectedValue(new ApiError("Couldn't reach the server.", null));
    const { result } = await render(true);
    expect(result.current).toBeNull();
    expect(loadStreak()).toEqual(yesterday);
  });
});
