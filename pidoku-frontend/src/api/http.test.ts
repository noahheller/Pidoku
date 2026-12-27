import { describe, expect, it, vi } from 'vitest';
import { request, requestAsPlayer } from './http';
import { respond, signIn, startSignedOut } from './testApi';

vi.mock('./auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
startSignedOut();

describe('request', () => {
  it('reports an unreachable server', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status: null, message: expect.stringContaining("Couldn't reach") });
  });

  it('says the server is busy on a 503, or what the caller would rather say', async () => {
    respond(503, { title: 'Service Unavailable', status: 503, detail: 'No connection available' });
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status: 503, message: 'The Pidoku server is busy. Try again in a moment.' });
    await expect(request('/api/puzzles/random', {}, 'None ready yet.')).rejects.toMatchObject({ status: 503, message: 'None ready yet.' });
  });

  it("uses the problem detail's message for other errors", async () => {
    respond(400, { title: 'Bad Request', status: 400, detail: 'Unknown difficulty: x' });
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status: 400, message: 'Unknown difficulty: x' });
  });

  it.each([502, 504])('treats a %i from the proxy as an unreachable server', async (status) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>Bad gateway</html>', { status }));
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status, message: expect.stringContaining("Couldn't reach") });
  });

  it("hides a 500's details behind a friendly message", async () => {
    respond(500, { title: 'Internal Server Error', status: 500, detail: 'NullPointerException in PuzzleService' });
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status: 500, message: 'Something went wrong on the Pidoku server. Try again in a moment.' });
  });

  it('falls back to a generic message when a 4xx body is not JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>Not found</html>', { status: 404 }));
    await expect(request('/api/puzzles/random')).rejects.toMatchObject({ status: 404, message: 'The server returned an error (404).' });
  });
});

describe('requestAsPlayer', () => {
  it("signs the request with the player's token", async () => {
    signIn('token-1');
    const fetchMock = respond(200, { ok: true });
    await expect(requestAsPlayer('/api/players/me', { method: 'PATCH', body: { displayName: 'Ada' } })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/players/me',
      expect.objectContaining({ method: 'PATCH', body: '{"displayName":"Ada"}', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer token-1' } }),
    );
  });

  it("doesn't call the API when the player can't be signed in", async () => {
    const fetchMock = respond(200, {});
    await expect(requestAsPlayer('/api/players/me')).rejects.toMatchObject({ status: null, message: expect.stringContaining("Couldn't sign you in") });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
