import { describe, expect, it, vi } from 'vitest';
import { respond, signIn, startSignedOut } from '../api/testApi';
import { fetchProfile } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('fetchProfile', () => {
  it("fetches a player's profile as of the player's date", async () => {
    signIn('token-1');
    const fetchMock = respond(200, { id: 3, displayName: 'Bob' });
    await fetchProfile(3, undefined, new Date(2026, 10, 17, 23, 30));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/players/3/profile?today=2026-11-17');
  });
});
