import { ArrowLeft, ArrowRight, Flame, Footprints, Trophy, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Board } from '../board/Board';
import { PiSays } from '../board/PiGuide';
import { useLatest } from '../board/useLatest';
import { strategyName } from '../game/strategies';
import { moveHighlight } from '../practice/practice';
import { Card } from '../ui/Card';
import type { BreakdownStep, PuzzleBreakdown } from './api';
import { BreakdownSummary } from './BreakdownSummary';
import { boardAt, nearestVisible, visibleSteps } from './steps';
import { loadBreakdownAllSteps, saveBreakdownAllSteps } from './storage';

/**
 * Stepping through the solve: the key steps, or every one, with the board as it was before each.
 *
 * @param initialStep where to open (from the address); shown even when it isn't a key step
 * @param onStep      told which step is shown, for the address
 * @param onBack      when set, a "Back to your solve" button calls it (the player came from their replay)
 */
export function Walkthrough({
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
  const tellStep = useLatest(onStep);
  useEffect(() => {
    if (index < steps.length) tellStep.current?.(index);
  }, [index, steps.length, tellStep]);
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
  const highlight = useMemo(() => (step ? moveHighlight(breakdown.size, step) : null), [breakdown.size, step]);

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
