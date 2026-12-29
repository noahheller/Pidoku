import { useEffect } from 'react';
import { sendPendingCompletions } from '../api/completions';
import { flushEvents } from '../api/events';

/**
 * Sends what the API couldn't be told about at the time (solves, see api/completions.ts, and analytics
 * events): when the app opens, and whenever the connection comes back.
 */
export function useSendPending() {
  useEffect(() => {
    const send = () => {
      void sendPendingCompletions();
      void flushEvents();
    };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, []);
}
