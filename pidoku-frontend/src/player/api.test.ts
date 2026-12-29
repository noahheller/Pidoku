import { describe, expect, it, vi } from 'vitest';
import { respond, respondNothing, signIn, startSignedOut } from '../api/testApi';
import { createSupporterCode, deletePlayer } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('the player', () => {
  it('asks for a supporter code', async () => {
    signIn('token-1');
    const code = { code: 'PI-7K3M9QAB', expiresAt: '2026-12-26T12:00:00Z' };
    const fetchMock = respond(200, code);
    await expect(createSupporterCode()).resolves.toEqual(code);
    expect(fetchMock).toHaveBeenCalledWith('/api/players/me/supporter-code', expect.objectContaining({ method: 'POST' }));
  });

  it("deletes the signed-in player's data", async () => {
    signIn('token-1');
    const fetchMock = respondNothing();
    await expect(deletePlayer()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/players/me', expect.objectContaining({ method: 'DELETE' }));
  });
});
