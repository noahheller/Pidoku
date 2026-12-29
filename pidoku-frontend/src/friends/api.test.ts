import { describe, expect, it, vi } from 'vitest';
import { respond, respondNothing, signIn, startSignedOut } from '../api/testApi';
import { acceptFriendRequest, removeFriend, sendFriendRequest } from './api';

vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('friends', () => {
  it('sends a friend request by code or by player id', async () => {
    signIn('token-1');
    const sent = { status: 'sent', friend: { id: 3, displayName: 'Bob', currentStreak: null } };
    // A new response each call: a body can only be read once.
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(sent), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await expect(sendFriendRequest({ friendCode: '7kq4m2xd' })).resolves.toEqual(sent);
    expect(fetchMock).toHaveBeenCalledWith('/api/friends/requests', expect.objectContaining({ method: 'POST', body: JSON.stringify({ friendCode: '7kq4m2xd' }) }));
    await sendFriendRequest({ playerId: 3 });
    expect(fetchMock).toHaveBeenLastCalledWith('/api/friends/requests', expect.objectContaining({ body: JSON.stringify({ playerId: 3 }) }));
  });

  it("passes on the server's reason for refusing a code", async () => {
    signIn('token-1');
    respond(404, { status: 404, detail: "No player has the friend code 'ZZZZZZZZ'." });
    await expect(sendFriendRequest({ friendCode: 'ZZZZZZZZ' })).rejects.toMatchObject({ status: 404, message: "No player has the friend code 'ZZZZZZZZ'." });
  });

  it('accepts a friend request', async () => {
    signIn('token-1');
    const fetchMock = respond(200, { id: 3, displayName: 'Bob', currentStreak: null });
    await acceptFriendRequest(3);
    expect(fetchMock).toHaveBeenCalledWith('/api/friends/requests/3/accept', expect.objectContaining({ method: 'POST' }));
  });

  it('removes a friend, expecting no content back', async () => {
    signIn('token-1');
    const fetchMock = respondNothing();
    await expect(removeFriend(3)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/friends/3', expect.objectContaining({ method: 'DELETE' }));
  });
});
