import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { OpenedPuzzle } from './opening';

/** What the puzzle on this page was opened with; empty for a link opened cold. */
export function useOpenedPuzzle(): Partial<OpenedPuzzle> {
  const state: unknown = useLocation().state;
  return typeof state === 'object' && state !== null ? (state as Partial<OpenedPuzzle>) : {};
}

/**
 * The replay flag and notice the puzzle was opened with, read once. They're then dropped from the
 * history entry, so reloading the page continues the game instead of restarting its clock again.
 */
export function useOpenedOnce(): { replay: boolean; notice: string | null } {
  const state = useOpenedPuzzle();
  const navigate = useNavigate();
  const location = useLocation();
  const [opened] = useState(() => ({ replay: state.replay === true, notice: state.notice ?? null }));
  useEffect(() => {
    if (state.replay || state.notice) void navigate(location, { replace: true, state: { puzzle: state.puzzle, timeToBeat: state.timeToBeat } });
  }, [state, navigate, location]);
  return opened;
}
