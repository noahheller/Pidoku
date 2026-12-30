import { idToken } from './auth';

/**
 * How everything here talks to the Pidoku API. The calls themselves are with the feature that makes them
 * (its `api.ts`), or beside this file when several do. URLs are relative: in production Firebase Hosting
 * rewrites /api/** to Cloud Run (firebase.json), and in development Vite proxies /api to the API on :8080
 * (vite.config.ts).
 */

const BUSY = 'The Pidoku server is busy. Try again in a moment.';
const UNREACHABLE = "Couldn't reach the Pidoku server. Check your connection and try again.";
/** For what's a bug on the server's side: its details mean nothing to a player. */
export const SERVER_ERROR = 'Something went wrong on the Pidoku server. Try again in a moment.';

/** A failed API call, with a message fit to show the player. */
export class ApiError extends Error {
  /** The HTTP status, or null when the API couldn't be reached at all. */
  readonly status: number | null;
  /** The problem details body the API sent with the error, if any (e.g. a drill limit's `nextDrillAt`). */
  readonly problem: Record<string, unknown> | null;

  constructor(message: string, status: number | null, problem: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }
}

/** What to tell the player about a failed call: an ApiError's message is written for them. */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Whether the API refused a request for good (a 4xx), so sending it again won't help, as opposed
 * to not being reachable, timing out, being busy (429) or not accepting the sign-in right now (401).
 */
export function isRefusedForGood(e: unknown): boolean {
  return e instanceof ApiError && e.status !== null && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON. */
  body?: unknown;
  /** A Firebase ID token to sign the request with; left out, the request is anonymous. */
  token?: string | null;
  signal?: AbortSignal;
  /** Let the request outlive the page (it's being hidden or closed). */
  keepalive?: boolean;
}

/**
 * Calls the API and returns its JSON. Errors become ApiErrors: 503 (the generator job hasn't
 * produced the puzzle yet) gets `unavailableMessage`, other errors the problem detail's `detail`
 * if it has one.
 */
export async function request<T>(url: string, { method = 'GET', body, token, signal, keepalive }: RequestOptions = {}, unavailableMessage = BUSY): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal, ...(keepalive ? { keepalive } : {}) });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(UNREACHABLE, null);
  }
  if (response.ok) {
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(SERVER_ERROR, response.status);
    }
  }
  if (response.status === 503) throw new ApiError(unavailableMessage, 503);
  // 502/504 come from whatever sits in front of the API (Firebase Hosting, or Vite's dev proxy)
  // when the API is down or doesn't answer: to the player that's the same as no connection.
  if (response.status === 502 || response.status === 504) throw new ApiError(UNREACHABLE, response.status);
  // Other server errors are bugs; their details mean nothing to a player.
  if (response.status >= 500) throw new ApiError(SERVER_ERROR, response.status);
  const problem = await problemBody(response);
  const detail = typeof problem?.detail === 'string' ? problem.detail : null;
  throw new ApiError(detail ?? `The server returned an error (${response.status}).`, response.status, problem);
}

/**
 * A call that needs a player: signed with their ID token, signing them in (and creating the player) first if
 * need be.
 *
 * @throws ApiError if they couldn't be signed in, without calling the API
 */
export async function requestAsPlayer<T>(url: string, options: Omit<RequestOptions, 'token'> = {}): Promise<T> {
  return request<T>(url, { ...options, token: await requireToken() });
}

/**
 * A GET for which sign-in is optional: sent with `token` if there is one, and again without it if
 * the token is refused (401), so a sign-in problem still gets the answer everyone gets.
 */
export async function withOptionalToken<T>(url: string, token: string | null, signal?: AbortSignal, unavailableMessage?: string): Promise<T> {
  try {
    return await request<T>(url, { token, signal }, unavailableMessage);
  } catch (e) {
    if (!(token && e instanceof ApiError && e.status === 401)) throw e;
    return request<T>(url, { signal }, unavailableMessage);
  }
}

export async function requireToken(): Promise<string> {
  const token = await idToken();
  if (token === null) throw new ApiError("Couldn't sign you in, so this game isn't being recorded.", null);
  return token;
}

/** An RFC 9457 problem details body, if the response has one. */
async function problemBody(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // Not JSON (e.g. an HTML error page from a proxy).
  }
  return null;
}

/**
 * Pings the liveness check so a scaled-to-zero Cloud Run instance starts booting while the app
 * loads and signs in, rather than on the player's first uncached request. Liveness doesn't query
 * the database, so pinging a running instance doesn't wake Neon; a cold start does, but on a
 * background thread while the JVM starts (DatabaseWarmup in the API). Fire and forget: failures
 * don't matter.
 */
export function warmUpApi(): void {
  fetch('/actuator/health/liveness', { cache: 'no-store' }).catch(() => {});
}
