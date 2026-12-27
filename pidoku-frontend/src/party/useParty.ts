import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import { fetchParty, type PartyState } from './api';
import { serverOffsetMs } from './party';

/** How a party is polled: a plain read, or for a racer, a progress report that answers with the party. */
export type PartyPoll = (code: string, signal: AbortSignal) => Promise<PartyState>;

/** How long to wait before trying again after a poll fails. */
export const RETRY_MS = 5000;

export interface PartyConnection {
  party: PartyState | null;
  /** Why the party couldn't be loaded at all (no such party), or why the last poll failed. */
  error: unknown;
  /** Polls are failing; the party on screen may be out of date. */
  reconnecting: boolean;
  /** How far the server's clock is ahead of this device's, for countdowns and race clocks. */
  offsetMs: number;
  /** Shows a party a request answered with (joining, starting), without waiting for the next poll. */
  apply: (party: PartyState) => void;
  /** Polls now. */
  refresh: () => void;
  /** Replaces the plain read with another poll (a racer's progress report), or null to go back to it. */
  setPoll: (poll: PartyPoll | null) => void;
}

/**
 * A party, kept current by polling: each answer says when to ask again (`pollAfterMs`), so the
 * server can slow everyone down without a deploy, and polling stops once nothing will change. It
 * pauses while the tab is hidden and picks up as soon as it's shown. A failed poll is retried every
 * {@link RETRY_MS}, except for a party that doesn't exist or can't be seen.
 */
export function useParty(code: string): PartyConnection {
  const [party, setParty] = useState<PartyState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);
  const [polls, setPolls] = useState(0);
  const poll = useRef<PartyPoll | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // The next poll's timer, and whether one was skipped while the tab was hidden.
    const next: { timer?: ReturnType<typeof setTimeout>; due: boolean } = { due: false };
    const schedule = (ms: number) => {
      clearTimeout(next.timer);
      next.timer = setTimeout(() => void tick(), ms);
    };
    const tick = async () => {
      if (document.visibilityState === 'hidden') {
        next.due = true;
        return;
      }
      next.due = false;
      const sentAt = Date.now();
      try {
        const polled = await (poll.current ?? fetchParty)(code, controller.signal);
        if (controller.signal.aborted) return;
        setOffsetMs(serverOffsetMs(sentAt, Date.now(), polled.serverTime));
        setParty(polled);
        setError(null);
        setReconnecting(false);
        if (polled.pollAfterMs !== null) schedule(polled.pollAfterMs);
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e);
        // No such party (or a code mistyped): trying again won't help.
        if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return;
        setReconnecting(true);
        schedule(RETRY_MS);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && next.due) schedule(0);
    };
    document.addEventListener('visibilitychange', onVisibility);
    void tick();
    return () => {
      controller.abort();
      clearTimeout(next.timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [code, polls]);

  const apply = useCallback((next: PartyState) => {
    setParty(next);
    setError(null);
  }, []);
  const refresh = useCallback(() => setPolls((n) => n + 1), []);
  const setPoll = useCallback((next: PartyPoll | null) => {
    poll.current = next;
  }, []);

  return { party, error, reconnecting, offsetMs, apply, refresh, setPoll };
}
