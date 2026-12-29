import { ArrowRight, GitCompareArrows, Route } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useLoad } from '../api/useLoad';
import { BreakdownSummary } from '../breakdown/BreakdownSummary';
import { fetchMarkedBreakdown } from '../breakdown/notStuck';
import { logBody } from '../breakdown/solveLog';
import { yourSolveLine } from '../breakdown/stuck';
import { SupportersOnly } from '../breakdown/SupportersOnly';
import type { MoveLog } from '../game/moveLog';
import { loadFinishedSolve } from '../storage/solveHistory';

/**
 * What the puzzle needed (free for anyone who solved it) and, for a supporter, the way into the
 * step-by-step walkthrough. Nothing if it can't be fetched: the result stands without it.
 */
export function SolveBreakdown({ shareCode, solveLog }: { shareCode: string; solveLog?: () => MoveLog | null }) {
  // The log as it is when the result first shows (the solve is over, so it won't change), or for a
  // solve finished earlier, the one this browser kept.
  // The notes go too: a notes pass across the board isn't being stuck (they're used for
  // the answer, never kept; a supporter's account keeps when the pass was).
  const [live] = useState(() => logBody(solveLog?.() ?? null, true));
  const { state } = useLoad(shareCode, async (signal) =>
    fetchMarkedBreakdown(shareCode, signal, live ?? logBody(await loadFinishedSolve(shareCode), true)),
  );
  if (state.status !== 'loaded') return null;
  const breakdown = state.value;
  const line = yourSolveLine(breakdown.yours);
  return (
    <div className="grid gap-2 border-t border-base-300 pt-4">
      <h3 className="flex items-center gap-1.5 font-semibold">
        <Route className="size-4 text-primary" aria-hidden="true" /> How it breaks down
      </h3>
      <BreakdownSummary breakdown={breakdown} />
      {line && <p className="text-sm" data-testid="your-solve-line">{line}</p>}
      {breakdown.supporter ? (
        // Secondary (the supporter color), so it stands out without competing with the next-puzzle button.
        <Link to={`/p/${shareCode}/breakdown`} className="btn btn-secondary w-full sm:w-fit">
          <GitCompareArrows className="size-5 shrink-0" aria-hidden="true" />
          {breakdown.yours ? 'Compare with the solver' : 'Step through the solve'}
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      ) : (
        <SupportersOnly compact />
      )}
    </div>
  );
}
