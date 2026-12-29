import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * Opens each new page at the top. The router keeps the scroll position, so a link near the bottom
 * of a long page (a combo card at the end of Practice) would otherwise open the next page scrolled
 * down. Firefox showed it; Chromium happens to reset the scroll while the next page is loading, so
 * the e2e tests (Chromium only) don't catch it. Back and forward (POP) are left alone, so going
 * back returns to where you were.
 */
export function useScrollToTopOnNewPage() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);
}
