import { useCallback, useRef, useState } from 'react';
import { errorMessage } from './client';

/** What a page needs to show about something the player asked for: that it's under way, and what went wrong. */
export interface Action<K> {
  busy: boolean;
  /** What the running action is on, if `run` was told: which row's button to show it at. */
  busyWith: K | null;
  /** Why the last one failed, fit to show the player; null once another is started. */
  error: string | null;
  /** For when the player moves on from it without trying again. */
  clearError: () => void;
  run: (action: () => Promise<unknown>, on?: K) => void;
}

/**
 * Runs what the player asks for (saving a name, joining a party) and keeps track of it for the
 * page. `useLoad` is for what a page shows; this is for what its buttons do. What to do with the
 * answer goes in the action itself, so a failure in either shows as the error:
 *
 *     const { busy, error, run } = useAction();
 *     const save = () => run(() => updateDisplayName(name).then(onSaved));
 *
 * Disable the button while it's `busy`. Should one be started during another, both run, and it's
 * `busy` until the newest is done.
 */
export function useAction<K = never>(): Action<K> {
  const [running, setRunning] = useState<{ on: K | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const newest = useRef(0);

  const run = useCallback((action: () => Promise<unknown>, on?: K) => {
    const id = ++newest.current;
    setRunning({ on: on ?? null });
    setError(null);
    void action()
      .then(() => null, errorMessage)
      .then((failure) => {
        if (failure !== null) setError(failure);
        if (newest.current === id) setRunning(null);
      });
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { busy: running !== null, busyWith: running?.on ?? null, error, clearError, run };
}
