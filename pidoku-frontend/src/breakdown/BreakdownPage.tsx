import { ArrowRight, Puzzle, Route, UserRound } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../api/http';
import { useLoad } from '../api/useLoad';
import type { MoveLog } from '../game/moveLog';
import { loadFinishedSolve, requestPersistence } from '../storage/solveHistory';
import { Card } from '../ui/Card';
import { Failed, Loading } from '../ui/LoadStatus';
import { SubPage } from '../ui/SubPage';
import type { PuzzleBreakdown } from './api';
import { BreakdownSummary } from './BreakdownSummary';
import { fetchMarkedBreakdown } from './notStuck';
import { logBody } from './solveLog';
import { yourSolveLine } from './stuck';
import { SupportersOnly } from './SupportersOnly';
import { useNotStuck } from './useNotStuck';
import { Walkthrough } from './Walkthrough';
import { YourSolve } from './YourSolve';

/**
 * `/p/{shareCode}/breakdown`: how a puzzle the player has solved breaks down. A supporter gets two
 * views: "Your solve" (their own, from this browser's record or their account's, see YourSolve)
 * and "Solver's route" (the engine's human solver's, a step at a time). Anyone else who solved it
 * sees the summary (as on the result screen), their longest think, and what supporters get. The
 * API only hands any of it out once the puzzle is solved.
 *
 * The tab, the replay's move and the solver's step are in the address (`?tab=solver&step=12`,
 * `?move=30`, both counted from 1), so a link or a reload comes back to the same place.
 */
export function BreakdownPage() {
  const { shareCode = '' } = useParams();
  // This browser's record of the solve goes along, for "Your solve"; a supporter without one gets theirs from their account.
  const { state, reload, update } = useLoad(shareCode, async (signal) => {
    const local = await loadFinishedSolve(shareCode);
    return { breakdown: await fetchMarkedBreakdown(shareCode, signal, logBody(local, true)), local };
  });

  return (
    <SubPage back={{ to: `/p/${shareCode}`, label: 'Puzzle' }} icon={Route} title="How it breaks down">
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' &&
        (state.error instanceof ApiError && state.error.status === 403 ? (
          <NotSolved shareCode={shareCode} />
        ) : state.error instanceof ApiError && state.error.status === 404 ? (
          <Navigate to="/" replace />
        ) : (
          <Failed message={state.message} onRetry={reload} />
        ))}
      {state.status === 'loaded' && <Loaded breakdown={state.value.breakdown} local={state.value.local} onReload={reload} onAnswer={(breakdown) => update((was) => ({ ...was, breakdown }))} />}
    </SubPage>
  );
}

/** A number from the address counted from 1, as an index from 0; null if it's missing or not a whole number in range. */
function indexParam(value: string | null, length: number): number | null {
  const n = Number(value);
  return value !== null && Number.isInteger(n) && n >= 1 && n <= length ? n - 1 : null;
}

/**
 * @param onReload fetches it all again
 * @param onAnswer takes a newer breakdown of the same solve, in place of this one
 */
function Loaded({ breakdown, local, onReload, onAnswer }: { breakdown: PuzzleBreakdown; local: MoveLog | null; onReload: () => void; onAnswer: (breakdown: PuzzleBreakdown) => void }) {
  const { yours, steps } = breakdown;
  const moves = yours?.moves;
  const [params, setParams] = useSearchParams();
  const comparing = breakdown.supporter && yours !== null && moves !== null && moves !== undefined && moves.length > 0;
  const tab = comparing && params.get('tab') !== 'solver' ? 'yours' : 'solver';
  const step = indexParam(params.get('step'), steps?.length ?? 0);
  const move = comparing ? indexParam(params.get('move'), moves.length) : null;
  // Worth keeping now: ask the browser not to clear the history when space runs low.
  useEffect(() => {
    if (comparing) requestPersistence();
  }, [comparing]);

  const { notStuck, mark, putBack } = useNotStuck(breakdown, local, onAnswer, onReload);

  /** Sets (or, with null, drops) address parameters, in place of the current entry. */
  const update = useCallback(
    (changes: Record<string, string | null>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const onMove = useCallback((position: number) => update({ move: position > 0 ? String(position + 1) : null }), [update]);
  const onStep = useCallback((index: number) => update({ step: String(index + 1) }), [update]);

  const route =
    steps && steps.length > 0 ? (
      <Walkthrough
        breakdown={breakdown}
        steps={steps}
        initialStep={step}
        onStep={onStep}
        onBack={comparing && move !== null ? () => update({ tab: null, step: null }) : undefined}
      />
    ) : (
      <Card>
        <BreakdownSummary breakdown={breakdown} />
      </Card>
    );
  if (!breakdown.supporter) {
    const line = yourSolveLine(yours);
    return (
      <>
        <Card>
          <BreakdownSummary breakdown={breakdown} />
          {line && <p className="text-sm">{line}</p>}
        </Card>
        <SupportersOnly />
      </>
    );
  }
  if (!comparing) return route;
  return (
    <>
      <div role="tablist" aria-label="Whose solve" className="tabs tabs-box w-fit">
        <button type="button" role="tab" aria-selected={tab === 'yours'} className={`tab gap-1.5 ${tab === 'yours' ? 'tab-active' : ''}`} onClick={() => update({ tab: null, step: null })}>
          <UserRound className="size-4" aria-hidden="true" /> Your solve
        </button>
        <button type="button" role="tab" aria-selected={tab === 'solver'} className={`tab gap-1.5 ${tab === 'solver' ? 'tab-active' : ''}`} onClick={() => update({ tab: 'solver' })}>
          <Route className="size-4" aria-hidden="true" /> Solver's route
        </button>
      </div>
      {tab === 'yours' ? (
        <YourSolve
          breakdown={breakdown}
          yours={yours}
          moves={moves}
          local={local}
          initialMove={move ?? 0}
          onMove={onMove}
          onSolverStep={(index) => update({ tab: 'solver', step: String(index + 1) })}
          notStuck={notStuck}
          onNotStuck={mark}
          onPutBack={putBack}
        />
      ) : (
        route
      )}
    </>
  );
}

function NotSolved({ shareCode }: { shareCode: string }) {
  return (
    <Card title={<><Puzzle className="size-5 text-primary" aria-hidden="true" /> Solve it first</>}>
      <p>A puzzle's breakdown opens once you've solved it, so it never gives one away.</p>
      <Link to={`/p/${shareCode}`} className="btn btn-primary btn-sm w-fit">
        Play the puzzle <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </Card>
  );
}
