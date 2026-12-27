import { afterEach, beforeEach, vi } from 'vitest';
import { existingIdToken, idToken } from './auth';
import type { ApiPuzzle } from './puzzles';

/**
 * For tests of the calls to the API (`api.ts` files): who's signed in, and what `fetch` answers. No test talks
 * to Firebase or the API. `vi.mock` only works from the test file itself, so each starts with:
 *
 *     vi.mock('../api/auth', () => ({ idToken: vi.fn(), existingIdToken: vi.fn() }));
 */

/** Signs the player in with this token, or makes signing in fail (null). */
export const signIn = (token: string | null) => vi.mocked(idToken).mockResolvedValue(token);

/** An account this browser already has (existingIdToken never signs anyone in). */
export const hasAccount = (token: string | null) => vi.mocked(existingIdToken).mockResolvedValue(token);

/** Signed out unless a test signs in, and with the real `fetch` back after each one. */
export function startSignedOut(): void {
  beforeEach(() => {
    vi.mocked(idToken).mockReset();
    vi.mocked(existingIdToken).mockReset();
    signIn(null);
    hasAccount(null);
  });
  afterEach(() => vi.restoreAllMocks());
}

/** Answers every call with this. */
export const respond = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

/** The answer to a call that has nothing to say. */
export const respondNothing = () => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

export const apiPuzzle = (overrides: Partial<ApiPuzzle> = {}): ApiPuzzle => ({
  id: 5,
  shareCode: '89TU533C',
  difficulty: 'easy',
  size: 9,
  givens: Array(81).fill(0),
  solution: Array(81).fill(3),
  clueCount: 30,
  score: 120,
  dependency: 4.2,
  hardestStrategy: 'NAKED_PAIR',
  dailyDate: null,
  ...overrides,
});
