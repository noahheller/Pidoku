import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existingIdToken } from '../api/auth';
import type { PuzzleDef } from '../game/puzzleFile';
import { fetchPuzzleLeaderboard, type Leaderboard, type LeaderboardEntry } from '../leaderboard/api';
import { loadProgress } from '../storage/progress';
import { challengeFor } from './challenge';

vi.mock('../api/auth', () => ({ existingIdToken: vi.fn() }));
vi.mock('../leaderboard/api', () => ({ fetchPuzzleLeaderboard: vi.fn() }));
vi.mock('../storage/progress', () => ({ loadProgress: vi.fn() }));

const puzzle = { id: 'p1', shareCode: '89TU533C', dailyDate: null } as unknown as PuzzleDef;
const board = (name: string) => ({ entries: [{ displayName: name, elapsedMs: 60_000, penaltyMs: 0, you: false } as LeaderboardEntry] }) as Leaderboard;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(existingIdToken).mockResolvedValue('token');
  vi.mocked(loadProgress).mockReturnValue(null);
  vi.mocked(fetchPuzzleLeaderboard).mockImplementation(async (_, { friendsOnly }) => board(friendsOnly ? 'Friend' : 'Anyone'));
});

describe('challengeFor', () => {
  it("is a friend's time for a player who's signed in", async () => {
    expect(await challengeFor(puzzle)).toMatchObject({ name: 'Friend', friend: true });
  });

  it("is anyone's time when signed out, without asking for friends' times", async () => {
    vi.mocked(existingIdToken).mockResolvedValue(null);
    expect(await challengeFor(puzzle)).toMatchObject({ name: 'Anyone', friend: false });
    expect(fetchPuzzleLeaderboard).toHaveBeenCalledTimes(1);
  });

  it('is nothing for a daily, a puzzle without a share link, or one already started', async () => {
    expect(await challengeFor({ ...puzzle, dailyDate: '2026-12-28' })).toBeNull();
    expect(await challengeFor({ ...puzzle, shareCode: undefined })).toBeNull();
    vi.mocked(loadProgress).mockReturnValue({} as ReturnType<typeof loadProgress>);
    expect(await challengeFor(puzzle)).toBeNull();
    expect(fetchPuzzleLeaderboard).not.toHaveBeenCalled();
  });

  it('is nothing when the leaderboards fail, so the puzzle just opens', async () => {
    vi.mocked(fetchPuzzleLeaderboard).mockRejectedValue(new Error('offline'));
    expect(await challengeFor(puzzle)).toBeNull();
  });
});
