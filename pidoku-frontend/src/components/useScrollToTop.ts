import { useEffect, useRef } from 'react';

/**
 * Scrolls the page back to the top whenever `step` changes (not on the first render). For pages
 * that move on without a new URL, like a lesson's next board or the next drill: App's scroll reset
 * only runs on a new path, so the player would otherwise land at the bottom, where the Next button
 * was, below the new board's instructions.
 *
 * It runs as an effect, after the step's autoFocus buttons have taken focus (focusing a button
 * scrolls it into view), so the page still ends up at the top. Chromium happens to land at the top
 * here anyway, so the e2e tests (Chromium only) can't catch it going missing.
 */
export function useScrollToTop(step: unknown): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
  }, [step]);
}
