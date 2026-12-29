import { describe, expect, it, vi } from 'vitest';
import { respond, signIn, startSignedOut } from '../api/testApi';
import { fetchSolves } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('the stats page', () => {
  it("asks for the player's solves as of their date", async () => {
    signIn('token-1');
    const solves = { supporter: false, currentStreak: 0, bestStreak: 0, unfinishedMs: 0, truncated: false, solves: [] };
    const fetchMock = respond(200, solves);
    await expect(fetchSolves(undefined, new Date(2026, 10, 26, 9))).resolves.toEqual(solves);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/players/me/stats/solves?today=2026-11-26');
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });
});
