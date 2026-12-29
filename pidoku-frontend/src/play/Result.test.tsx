// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { currentAccount, signInWithGoogle } from '../api/auth';
import { almostSolved } from '../board/testBoard';
import { fetchStreak } from '../player/api';
import { loadStreak } from '../player/storage';
import { Result } from './Result';

vi.mock('../api/auth', async (original) => ({ ...(await original<typeof import('../api/auth')>()), currentAccount: vi.fn(), signInWithGoogle: vi.fn() }));
vi.mock('../player/api', async (original) => ({ ...(await original<typeof import('../player/api')>()), fetchStreak: vi.fn() }));
// What else is on the result loads its own data, which isn't what these tests are about.
vi.mock('../leaderboard/Leaderboard', () => ({ LeaderboardView: () => null }));
vi.mock('./NamePrompt', () => ({ NamePrompt: () => null }));
vi.mock('./NextDailyButton', () => ({ NextDailyButton: () => null }));
vi.mock('./SolveBreakdown', () => ({ SolveBreakdown: () => null }));

const showDaily = () =>
  render(
    <MemoryRouter>
      <Result
        puzzle={almostSolved({ dailyDate: '2026-12-26' })}
        elapsedMs={95_000}
        mistakes={0}
        autoNotesUsed={false}
        hintsUsed={0}
        penaltyMs={0}
        recorded={{ status: 'recorded', elapsedMs: 95_000, late: false }}
        onExit={vi.fn()}
      />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.mocked(currentAccount).mockResolvedValue({ isAnonymous: true, email: null });
  vi.mocked(fetchStreak).mockResolvedValue({ current: 1, best: 1, solvedToday: true });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

it('shows the streak of the player signed in to, and keeps it for the home screen', async () => {
  showDaily();
  expect(await screen.findByText('1 day')).toBeTruthy();
  vi.mocked(signInWithGoogle).mockResolvedValue('switched');
  vi.mocked(fetchStreak).mockResolvedValue({ current: 40, best: 52, solvedToday: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
  expect(await screen.findByText('40 days')).toBeTruthy();
  expect(screen.queryByText('1 day')).toBeNull();
  expect(loadStreak()?.current).toBe(40);
});
