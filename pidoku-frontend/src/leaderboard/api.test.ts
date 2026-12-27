import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import { respond, signIn, startSignedOut } from '../api/testApi';
import { fetchLeaderboard, fetchPuzzleLeaderboard, type Leaderboard } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('fetchLeaderboard', () => {
  const board: Leaderboard = { date: '2026-11-17', difficulty: 'hard', shareCode: 'ABC234', friendsOnly: false, cleanOnly: false, autoNotesShown: false, total: 0, entries: [], you: null, fastestClean: null, signInToRank: false };

  it("asks for a daily's leaderboard, signed in if possible", async () => {
    signIn('token-1');
    const fetchMock = respond(200, board);
    await expect(fetchLeaderboard('2026-11-17', 'hard', { friendsOnly: false, cleanOnly: false })).resolves.toEqual(board);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/daily/2026-11-17/leaderboard?difficulty=hard');
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });

  it("shows everyone's times signed out", async () => {
    const fetchMock = respond(200, board);
    await fetchLeaderboard('2026-11-17', 'hard', { friendsOnly: false, cleanOnly: false });
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
  });

  it("fetches everyone's times without the token if the API refuses it", async () => {
    signIn('expired');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(board), { status: 200 }));
    await expect(fetchLeaderboard('2026-11-17', 'hard', { friendsOnly: false, cleanOnly: false })).resolves.toEqual(board);
    expect(fetchMock.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
  });

  it('asks for clean solves only', async () => {
    const fetchMock = respond(200, { ...board, cleanOnly: true });
    await fetchLeaderboard('2026-11-17', 'hard', { friendsOnly: false, cleanOnly: true });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/daily/2026-11-17/leaderboard?difficulty=hard&clean=true');
  });

  it('asks for solves with Auto notes too', async () => {
    const fetchMock = respond(200, { ...board, autoNotesShown: true });
    await fetchLeaderboard('2026-11-17', 'expert', { friendsOnly: false, cleanOnly: false, autoNotes: true });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/daily/2026-11-17/leaderboard?difficulty=expert&autoNotes=true');
  });

  it('asks for friends only, which needs sign-in', async () => {
    signIn('token-1');
    const fetchMock = respond(200, { ...board, friendsOnly: true });
    await fetchLeaderboard('2026-11-17', 'easy', { friendsOnly: true, cleanOnly: false });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/daily/2026-11-17/leaderboard?difficulty=easy&friends=true');

    signIn(null);
    await expect(fetchLeaderboard('2026-11-17', 'easy', { friendsOnly: true, cleanOnly: false })).rejects.toBeInstanceOf(ApiError);
  });
});

describe('fetchPuzzleLeaderboard', () => {
  const board: Leaderboard = { date: null, difficulty: 'fiendish', shareCode: 'K7QX2M', friendsOnly: false, cleanOnly: false, autoNotesShown: false, total: 0, entries: [], you: null, fastestClean: null, signInToRank: false };

  it("asks for any puzzle's leaderboard by share code", async () => {
    const fetchMock = respond(200, board);
    await expect(fetchPuzzleLeaderboard('K7QX2M', { friendsOnly: false, cleanOnly: false })).resolves.toEqual(board);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/K7QX2M/leaderboard');
  });

  it('adds the switches', async () => {
    signIn('token-1');
    const fetchMock = respond(200, board);
    await fetchPuzzleLeaderboard('K7QX2M', { friendsOnly: true, cleanOnly: true });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/K7QX2M/leaderboard?friends=true&clean=true');
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });
});
