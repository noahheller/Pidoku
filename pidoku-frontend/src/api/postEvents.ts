import { cachedIdToken, existingIdToken } from './auth';
import { request } from './http';

/** An analytics event as the API takes it (pidoku-api's EventController.EventRequest). */
export interface ApiEvent {
  type: 'share' | 'share_arrival' | 'abandoned' | 'tutorial_completed' | 'tutorial_skipped';
  puzzleId?: number;
  detail?: Record<string, string | number | boolean | null>;
  /** ISO timestamp of when it happened. */
  occurredAt: string;
}

/**
 * Sends analytics events (see api/events.ts, which queues them). Signs with the account this
 * browser already has; never signs anyone in.
 *
 * @param keepalive for events sent as the page closes (uses the token already at hand)
 * @returns false if there's no account to send them for yet
 * @throws ApiError if they couldn't be sent
 */
export async function postEvents(events: ApiEvent[], keepalive = false): Promise<boolean> {
  const token = keepalive ? cachedIdToken() : await existingIdToken();
  if (!token) return false;
  await request<void>('/api/events', { method: 'POST', body: events, token, keepalive });
  return true;
}
