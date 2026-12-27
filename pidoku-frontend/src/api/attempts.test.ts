import { describe, expect, it, vi } from 'vitest';
import { completeAttempt, startAttempt, type Attempt } from './attempts';
import { ApiError } from './http';
import { respond, signIn, startSignedOut } from './testApi';

vi.mock('./auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('attempts', () => {
  const attempt: Attempt = { id: 12, puzzleId: 5, startedAt: '2026-11-16T10:00:00Z', completedAt: null, elapsedMs: null, mistakes: 0, hintsUsed: 0, hintPenaltyMs: 0, penaltyMs: 0, activeMs: null, late: false, progress: null, progressUpdatedAt: null, autoNotesUsed: false };

  it('starts an attempt at a puzzle as the signed-in player', async () => {
    signIn('token-1');
    const fetchMock = respond(200, attempt);
    await expect(startAttempt(5)).resolves.toEqual(attempt);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/attempts',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ puzzleId: 5 }), headers: expect.objectContaining({ Authorization: 'Bearer token-1', 'Content-Type': 'application/json' }) }),
    );
  });

  it('says so when the player restarted the puzzle', async () => {
    signIn('token-1');
    const fetchMock = respond(200, attempt);
    await startAttempt(5, true);
    expect(fetchMock).toHaveBeenCalledWith('/api/attempts', expect.objectContaining({ body: JSON.stringify({ puzzleId: 5, restart: true }) }));
  });

  it('completes an attempt with the grid and mistakes', async () => {
    signIn('token-1');
    const fetchMock = respond(200, { ...attempt, completedAt: '2026-11-16T10:04:12Z', elapsedMs: 252000, mistakes: 2 });
    await expect(completeAttempt(12, { grid: [3, 1, 4], mistakes: 2 })).resolves.toMatchObject({ elapsedMs: 252000 });
    expect(fetchMock).toHaveBeenCalledWith('/api/attempts/12/complete', expect.objectContaining({ method: 'POST', body: JSON.stringify({ grid: [3, 1, 4], mistakes: 2 }) }));
  });

  it('sends the active time and how late the completion is when given', async () => {
    signIn('token-1');
    const fetchMock = respond(200, { ...attempt, completedAt: '2026-11-16T10:04:12Z', elapsedMs: 252000 });
    await completeAttempt(12, { grid: [3], mistakes: 0, activeMs: 250000, lateByMs: 60000 });
    expect(fetchMock).toHaveBeenCalledWith('/api/attempts/12/complete', expect.objectContaining({ body: JSON.stringify({ grid: [3], mistakes: 0, activeMs: 250000, lateByMs: 60000 }) }));
  });

  it('fails without calling the API when the player is signed out', async () => {
    const fetchMock = respond(200, attempt);
    await expect(startAttempt(5)).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
