import { describe, expect, it, vi } from 'vitest';
import { idToken } from '../api/auth';
import { apiPuzzle, hasAccount, respond, signIn, startSignedOut } from '../api/testApi';
import { fetchDailySummary, fetchRandom } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('fetchRandom', () => {
  it('asks for the difficulty and names the puzzle after it', async () => {
    respond(200, apiPuzzle({ difficulty: 'fiendish' }));
    const { puzzle, repeat } = await fetchRandom('fiendish');
    expect(puzzle.name).toBe('Fiendish');
    expect(repeat).toBe(false);
    expect(fetch).toHaveBeenCalledWith('/api/puzzles/random?difficulty=fiendish', expect.anything());
  });

  it('says when the puzzle is a repeat', async () => {
    respond(200, { ...apiPuzzle(), repeat: true });
    await expect(fetchRandom('easy')).resolves.toMatchObject({ repeat: true });
  });

  it('sends the ID token when signed in', async () => {
    signIn('token-1');
    const fetchMock = respond(200, apiPuzzle());
    await fetchRandom('easy');
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });

  it('sends no Authorization header when signed out', async () => {
    const fetchMock = respond(200, apiPuzzle());
    await fetchRandom('easy');
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
  });

  it('fetches without the token if the API refuses it', async () => {
    signIn('expired');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(apiPuzzle()), { status: 200 }));
    await expect(fetchRandom('easy')).resolves.toMatchObject({ puzzle: { id: 'api-89TU533C' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
  });
});

describe('fetchDailySummary', () => {
  const dailies = [{ difficulty: 'easy', solved: 3, fastest: { displayName: 'Ada', elapsedMs: 90000, you: false }, friendsSolved: null, friendsFastest: null }];

  it("asks for the date's numbers without signing anyone in", async () => {
    signIn('would-create-an-account');
    const fetchMock = respond(200, { date: '2026-11-17', dailies });
    await expect(fetchDailySummary('2026-11-17')).resolves.toEqual(dailies);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/puzzles/daily/2026-11-17/summary');
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
    expect(idToken).not.toHaveBeenCalled();
  });

  it('sends the token of an account this browser already has, for friends', async () => {
    hasAccount('token-1');
    const fetchMock = respond(200, { date: '2026-11-17', dailies });
    await fetchDailySummary('2026-11-17');
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token-1' });
  });

  it("gets everyone's numbers without the token if the API refuses it", async () => {
    hasAccount('expired');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ date: '2026-11-17', dailies }), { status: 200 }));
    await expect(fetchDailySummary('2026-11-17')).resolves.toEqual(dailies);
    expect(fetchMock.mock.calls[1][1]?.headers).not.toHaveProperty('Authorization');
  });
});
