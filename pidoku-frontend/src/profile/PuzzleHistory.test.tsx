// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { almostSolved } from '../board/testBoard';
import { fetchHistory, type HistoryEntry, type PlayerProfile } from './api';
import { PuzzleHistory } from './PuzzleHistory';

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), fetchHistory: vi.fn() }));

const ada = { id: 7, displayName: 'Ada', you: false, friendsSince: null, historyVisible: true } as PlayerProfile;

const solved = (id: string): HistoryEntry => ({
  puzzle: almostSolved({ id, shareCode: id }),
  solve: { completedAt: '2026-12-26T12:00:00Z', elapsedMs: 95_000, penaltyMs: 0, mistakes: 0, hintsUsed: 0, autoNotesUsed: false, late: false },
  others: [],
});

const settle = () => act(async () => {});
const rows = () => screen.queryAllByRole('listitem').length;
const more = () => screen.queryByRole<HTMLButtonElement>('button', { name: /more/ });
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByText(name));
  await settle();
};

beforeEach(async () => {
  vi.mocked(fetchHistory).mockResolvedValue({ entries: [solved('A'), solved('B')], hasMore: true });
  render(
    <MemoryRouter>
      <PuzzleHistory profile={ada} onPlay={vi.fn()} />
    </MemoryRouter>,
  );
  await settle();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Show more', () => {
  it('adds the next page to the puzzles shown, until there is none', async () => {
    vi.mocked(fetchHistory).mockResolvedValue({ entries: [solved('C')], hasMore: false });
    await press('Show more');
    expect(fetchHistory).toHaveBeenLastCalledWith(7, { offset: 2, inCommon: false });
    expect(rows()).toBe(3);
    expect(more()).toBeNull();
  });

  it('can be tried again when it failed, with the puzzles so far still there', async () => {
    vi.mocked(fetchHistory).mockRejectedValueOnce(new ApiError('Offline', null)).mockResolvedValue({ entries: [solved('C')], hasMore: false });
    await press('Show more');
    expect(rows()).toBe(2);
    await press("Couldn't load more. Try again");
    expect(rows()).toBe(3);
  });

  it('is only about the tab it was pressed on', async () => {
    let fail: (e: Error) => void = () => undefined;
    vi.mocked(fetchHistory).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await press('Show more');
    expect(more()?.disabled).toBe(true);
    await press('In common');
    expect(more()?.disabled).toBe(false);
    fail(new ApiError('Offline', null));
    await settle();
    expect(more()?.textContent).toBe('Show more');
  });
});
