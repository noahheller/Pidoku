import { ArrowLeft, ArrowRight, Coffee, Flame, Footprints, Lock, Puzzle, Route, Trophy, Undo2, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { ApiError, type BreakdownStep, type PuzzleBreakdown } from '../api/client';
import { fetchMarkedBreakdown, markNotStuck, takeBackNotStuck } from '../api/notStuck';
import { useLoad } from '../api/useLoad';
import { boardAt, logBody, nearestVisible, stepHighlight, stuckTeaser, summaryLine, teaserLine, techniqueLabel, visibleSteps } from '../game/breakdown';
import type { MoveLog } from '../game/moveLog';
import { loadFinishedSolve, requestPersistence } from '../game/solveHistory';
import { LESSON_TECHNIQUES } from '../game/practice';
import { loadBreakdownAllSteps, loadNotStuck, saveBreakdownAllSteps } from '../game/storage';
import { strategyName } from '../game/strategies';
import { KOFI_URL } from '../support';
import { Board } from './Board';
import { PiSays } from './PiGuide';
import { Card, Failed, Loading, SubPage } from './SubPage';
import { YourSolve } from './YourSolve';

const WITH_LESSON = new Set(LESSON_TECHNIQUES.map((t) => t.strategy));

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

  // The moves the player says they weren't stuck before. The server left these out; any marked since
  // are left out by YourSolve. Kept here, as that comes and goes with its tab.
  const [notStuck, setNotStuck] = useState<readonly number[]>(() => yours?.notStuck ?? loadNotStuck(breakdown.shareCode)?.times ?? []);
  const sentLog = (withNotes: boolean) => (yours?.source === 'device' ? logBody(local, withNotes) : null);
  const mark = (t: number) => {
    setNotStuck((was) => [...was, t]);
    // Not sent (offline, say): this browser remembers it, and sends it with the next breakdown.
    markNotStuck(breakdown.shareCode, t, sentLog(false)).catch(() => {});
  };
  const putBack = () => {
    setNotStuck([]);
    takeBackNotStuck(breakdown.shareCode, notStuck, sentLog(true)).then((answer) => {
      // The answer has the moments again, with their ways on, and any marked on another device meanwhile.
      setNotStuck(answer.yours?.notStuck ?? []);
      onAnswer(answer);
    }, onReload);
  };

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
    return (
      <>
        <Card>
          <BreakdownSummary breakdown={breakdown} />
          {yours?.stuck ? <p className="text-sm">{stuckTeaser(yours.stuck)}</p> : yours?.longestThink && <p className="text-sm">{teaserLine(yours.longestThink)}</p>}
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

/**
 * What a puzzle needed, for anyone who solved it: the techniques with how often each came up (the
 * hardest marked, each with a lesson linked to it), and a line on what made it hard. Technique names
 * only, nothing about where they came up.
 */
export function BreakdownSummary({ breakdown }: { breakdown: PuzzleBreakdown }) {
  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-1.5" aria-label="Techniques it needed">
        {breakdown.techniques.map((t) => {
          const hardest = t.strategy === breakdown.hardestStrategy;
          const label = techniqueLabel(t.strategy, t.count);
          const className = `badge ${hardest ? 'badge-primary' : 'badge-outline'} gap-1`;
          const content = (
            <>
              {hardest && <Flame className="size-3.5" aria-hidden="true" />}
              {label}
              {hardest && <span className="sr-only"> (the hardest)</span>}
            </>
          );
          return (
            <li key={t.strategy}>
              {WITH_LESSON.has(t.strategy) ? (
                <Link to={`/practice/${t.strategy}`} className={`${className} hover:underline`} title={`The ${strategyName(t.strategy)} lesson`}>
                  {content}
                </Link>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-base-content/70">
        {summaryLine(breakdown)} {breakdown.stepCount} steps in all.
      </p>
    </div>
  );
}

/** For a player without a supporter badge: what the walkthrough is, and where to get it. */
export function SupportersOnly({ compact = false }: { compact?: boolean }) {
  const text = 'Supporters can set their own solve against the solver\'s (where their time went, their longest time spent thinking, a replay) and step through the whole solve, move by move.';
  if (compact) {
    return (
      <p className="flex items-start gap-1.5 text-sm">
        <Lock className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
        <span>
          {text}{' '}
          {KOFI_URL !== null && (
            <Link to="/me/support" className="link link-primary">
              Support Pidoku
            </Link>
          )}
        </span>
      </p>
    );
  }
  return (
    <Card title={<><Lock className="size-5 text-secondary" aria-hidden="true" /> Your solve and the solver's, for supporters</>}>
      <p>{text} It's a thank-you for supporting Pidoku on Ko-fi, and it's only for puzzles you've already solved.</p>
      {KOFI_URL !== null && (
        <Link to="/me/support" className="btn btn-secondary btn-sm w-fit">
          <Coffee className="size-4" aria-hidden="true" /> Support Pidoku
        </Link>
      )}
    </Card>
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

/**
 * Stepping through the solve: the key steps, or every one, with the board as it was before each.
 *
 * @param initialStep where to open (from the address); shown even when it isn't a key step
 * @param onStep      told which step is shown, for the address
 * @param onBack      when set, a "Back to your solve" button calls it (the player came from their replay)
 */
function Walkthrough({
  breakdown,
  steps,
  initialStep = null,
  onStep,
  onBack,
}: {
  breakdown: PuzzleBreakdown;
  steps: BreakdownStep[];
  initialStep?: number | null;
  onStep?: (index: number) => void;
  onBack?: () => void;
}) {
  const [all, setAll] = useState(loadBreakdownAllSteps);
  // The step opened at stays among the key steps, so it can be stepped back to.
  const [pinned] = useState(initialStep);
  const shownWith = useCallback(
    (on: boolean) => {
      const shown = visibleSteps(steps, on);
      return pinned === null || shown.includes(pinned) ? shown : [...shown, pinned].sort((a, b) => a - b);
    },
    [steps, pinned],
  );
  const visible = useMemo(() => shownWith(all), [shownWith, all]);
  // A step's index, or steps.length for the solved board at the end.
  const [index, setIndex] = useState(() => initialStep ?? visible[0] ?? 0);
  const onStepRef = useRef(onStep);
  useEffect(() => {
    onStepRef.current = onStep;
  });
  useEffect(() => {
    if (index < steps.length) onStepRef.current?.(index);
  }, [index, steps.length]);
  // Opened at a step (from the player's replay, or a link): straight to it.
  useEffect(() => {
    if (pinned !== null) document.getElementById('breakdown-step')?.scrollIntoView({ block: 'start' });
  }, [pinned]);
  const end = steps.length;
  const position = index === end ? visible.length : visible.indexOf(index);
  const previous = position > 0 ? visible[position - 1] : null;
  const next = index === end ? null : (visible[position + 1] ?? end);
  const step = index < end ? steps[index] : null;

  const board = useMemo(() => boardAt(breakdown, index), [breakdown, index]);
  const highlight = useMemo(() => (step ? stepHighlight(breakdown.size, step) : null), [breakdown.size, step]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Arrows still step from the "Show every step" switch, which has no use for them.
      const typing = event.target instanceof HTMLInputElement && event.target.type !== 'checkbox';
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft' && previous !== null) setIndex(previous);
      else if (event.key === 'ArrowRight' && next !== null) setIndex(next);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previous, next]);

  const showAll = (on: boolean) => {
    setAll(on);
    saveBreakdownAllSteps(on);
    if (index !== end) setIndex(nearestVisible(shownWith(on), index));
  };

  return (
    <>
      <Card>
        <BreakdownSummary breakdown={breakdown} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="toggle toggle-sm toggle-primary" checked={all} onChange={(e) => showAll(e.target.checked)} />
            Show every step
          </label>
          {breakdown.hardestStep >= 0 && index !== breakdown.hardestStep && (
            <button type="button" className="btn btn-plain btn-xs" onClick={() => setIndex(breakdown.hardestStep)}>
              <Flame className="size-3.5" aria-hidden="true" /> Jump to the hardest step
            </button>
          )}
        </div>
      </Card>

      <section className="grid scroll-mt-4 gap-3" aria-live="polite" aria-labelledby="breakdown-step">
        <h2 id="breakdown-step" className="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
          {step ? (
            <>
              <span className="tabular-nums">
                Step {index + 1} of {steps.length}
              </span>
              <span className="badge badge-sm badge-outline">{strategyName(step.strategy)}</span>
              {index === breakdown.hardestStep && (
                <span className="badge badge-sm badge-primary gap-1">
                  <Flame className="size-3" aria-hidden="true" /> Hardest step
                </span>
              )}
              {!all && (
                <span className="ml-auto tabular-nums">
                  Key move {position + 1} of {visible.length}
                </span>
              )}
            </>
          ) : (
            <span className="flex items-center gap-1.5">
              <Trophy className="size-4 text-success" aria-hidden="true" /> Solved
            </span>
          )}
          {onBack && (
            <button type="button" className="btn btn-plain btn-xs" onClick={onBack}>
              <Undo2 className="size-3.5" aria-hidden="true" /> Back to your solve
            </button>
          )}
        </h2>
        <PiSays mood={step ? 'talk' : 'happy'}>
          <p>{step ? step.text : `That's the whole solve: ${steps.length} steps, the easiest move every time.`}</p>
          {step && step.cell === null && (
            <p className="mt-1 text-xs text-base-content/60">The notes are the solver's at this point. The dashed cells lose candidates.</p>
          )}
        </PiSays>
        <div className="flex justify-center">
          <Board state={board} onSelect={() => {}} highlight={highlight} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="btn btn-plain btn-sm" disabled={previous === null} onClick={() => previous !== null && setIndex(previous)}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Previous
          </button>
          {next !== null ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setIndex(next)}>
              {next === end ? 'Finish' : 'Next'} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="btn btn-plain btn-sm" onClick={() => setIndex(visible[0] ?? 0)}>
              <Footprints className="size-4" aria-hidden="true" /> From the start
            </button>
          )}
        </div>
      </section>
    </>
  );
}
