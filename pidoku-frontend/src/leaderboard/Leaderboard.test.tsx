// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchLeaderboard, type Leaderboard, type LeaderboardEntry } from './api';
import { LeaderboardView } from './Leaderboard';

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), fetchLeaderboard: vi.fn() }));

const LONG_NAME = 'Bartholomew Featherstonehaugh Cavendish';

const entry = (rank: number, displayName: string | null, overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  rank,
  displayName,
  profileId: null,
  elapsedMs: rank * 60_000,
  penaltyMs: 0,
  mistakes: 0,
  hintsUsed: 0,
  autoNotesUsed: false,
  late: false,
  you: false,
  fastestClean: false,
  supporter: false,
  playerId: null,
  friend: false,
  ...overrides,
});

const showBoard = (entries: LeaderboardEntry[], you: LeaderboardEntry | null = null) => {
  const board: Leaderboard = {
    date: '2026-12-29',
    difficulty: 'easy',
    shareCode: 'ABCD2345',
    friendsOnly: false,
    cleanOnly: false,
    autoNotesShown: false,
    total: entries.length,
    entries,
    you,
    fastestClean: null,
    signInToRank: false,
  };
  vi.mocked(fetchLeaderboard).mockResolvedValue(board);
  render(
    <MemoryRouter>
      <LeaderboardView date="2026-12-29" difficulty="easy" />
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

it('marks the supporters, whatever their name, and no one else', async () => {
  const you = entry(4, 'Grace', { supporter: true, you: true, profileId: 7 });
  showBoard([entry(1, 'Ada', { supporter: true }), entry(2, 'Maya'), entry(3, LONG_NAME, { supporter: true }), you, entry(5, null, { supporter: true })], you);
  const rows = within(await screen.findByRole('list', { name: /^Everyone/ })).getAllByRole('listitem');
  expect(rows.map((row) => within(row).queryByText('Pidoku supporter') !== null)).toEqual([true, false, true, true, true]);
});

it('offers a player without a name to pick one, on their own row only', async () => {
  const you = entry(2, null, { you: true });
  showBoard([entry(1, null), you], you);
  const rows = within(await screen.findByRole('list', { name: /^Everyone/ })).getAllByRole('listitem');
  expect(rows.map((row) => within(row).queryByRole('link', { name: 'Pick a name' }) !== null)).toEqual([false, true]);
});
