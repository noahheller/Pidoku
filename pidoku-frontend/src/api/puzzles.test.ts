import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './http';
import { fetchDailyOn, toPuzzleDef } from './puzzles';
import { apiPuzzle, respond, signIn, startSignedOut } from './testApi';

vi.mock('./auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('toPuzzleDef', () => {
  it('maps an API puzzle to a PuzzleDef keyed by share code', () => {
    expect(toPuzzleDef(apiPuzzle(), 'Easy')).toEqual({
      id: 'api-89TU533C',
      apiId: 5,
      shareCode: '89TU533C',
      dailyDate: undefined,
      name: 'Easy',
      difficulty: 'Easy',
      size: 9,
      givens: apiPuzzle().givens,
      solution: apiPuzzle().solution,
      score: 120,
      hardestStrategy: 'NAKED_PAIR',
      dependency: 4.2,
    });
  });

  it('names a puzzle after its difficulty, and a daily as one, keeping its date', () => {
    expect(toPuzzleDef(apiPuzzle({ difficulty: 'hard' })).name).toBe('Hard');
    expect(toPuzzleDef(apiPuzzle({ difficulty: 'hard', dailyDate: '2026-11-17' }))).toMatchObject({ name: 'Daily Hard', dailyDate: '2026-11-17' });
  });

  it('rejects grids of the wrong length', () => {
    expect(() => toPuzzleDef(apiPuzzle({ givens: [1, 2, 3] }), 'Easy')).toThrow(ApiError);
  });
});

describe('fetchDailyOn', () => {
  it('names each daily after its difficulty, keeping the order', async () => {
    respond(200, { date: '2026-11-16', puzzles: [apiPuzzle(), apiPuzzle({ shareCode: 'ABCDEFGH', difficulty: 'hard' })] });
    const daily = await fetchDailyOn('2026-11-16');
    expect(daily.date).toBe('2026-11-16');
    expect(daily.puzzles.map((p) => p.name)).toEqual(['Daily Easy', 'Daily Hard']);
    expect(fetch).toHaveBeenCalledWith('/api/puzzles/daily/2026-11-16', expect.anything());
  });

  it("gives each puzzle the response's date", async () => {
    respond(200, { date: '2026-11-15', puzzles: [apiPuzzle()] });
    const daily = await fetchDailyOn('2026-11-15');
    expect(daily.puzzles[0].dailyDate).toBe('2026-11-15');
  });

  it('never sends the ID token, so the CDN can cache the response', async () => {
    signIn('token-1');
    const fetchMock = respond(200, { date: '2026-11-16', puzzles: [apiPuzzle()] });
    await fetchDailyOn('2026-11-16');
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
  });

  it('explains a 503 as the puzzles not being ready yet', async () => {
    respond(503, { title: 'Service Unavailable', status: 503, detail: 'No daily puzzles for 2026-11-16' });
    await expect(fetchDailyOn('2026-11-16')).rejects.toMatchObject({ status: 503, message: expect.stringContaining("aren't ready yet") });
  });
});
