import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { recordEvent } from '../api/events';
import { hasAccount } from '../storage/account';

/** Whether this browser had never signed in when the page loaded, before anything here signs it in. */
const firstVisit = !hasAccount();

let arrivalRecorded = false;

/**
 * Counts a visit from a share link (`?ref=share`, see shareUrl): whether a share brought someone
 * new is one of the questions analytics answers. The parameter is then dropped from the address,
 * so a reload or a link copied from the address bar doesn't count again.
 */
export function useShareArrival() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('ref') !== 'share') return;
    if (!arrivalRecorded) {
      arrivalRecorded = true;
      const shareCode = /^\/p\/([^/]+)/.exec(location.pathname)?.[1]?.toUpperCase() ?? null;
      recordEvent('share_arrival', { detail: { shareCode, newVisitor: firstVisit } });
    }
    params.delete('ref');
    const search = params.toString();
    void navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state as unknown });
  }, [location, navigate]);
}
