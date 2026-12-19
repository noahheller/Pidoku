import { ArrowUp, ChevronLeft, ChevronRight, Crosshair, Lightbulb, Pause, Play, Route, SkipBack, SkipForward, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PuzzleBreakdown, YourMove } from '../api/client';
import {
  adjacentMoment,
  easierCell,
  moveCaption,
  replayBoard,
  solverStepFor,
  stepHighlight,
  tipText,
  verdictText,
  VERDICTS,
  type MistakeDiagnosis,
  type Moment,
  type MomentKind,
  type MoveVerdict,
  type NotesCheck,
  type Phase,
  type ShownTip,
  type VerdictGroup,
} from '../game/breakdown';
import { formatTime } from '../game/format';
import type { LogEvent } from '../game/moveLog';
import { strategyName } from '../game/strategies';
import { Board, type BoardHighlight } from './Board';
import { PiSays } from './PiGuide';

/** How fast the replay plays: a move every this many ms. */
const PLAY_EVERY_MS = 700;

/** A moment's marker colour and what it's called. */
const MOMENT_STYLE: Record<MomentKind, { dot: string; name: string }> = {
  tip: { dot: 'bg-primary', name: 'a tip' },
  mistake: { dot: 'bg-error', name: 'a wrong digit' },
  hint: { dot: 'bg-warning', name: 'a hint' },
  think: { dot: 'bg-base-content/50', name: 'a long think' },
};

/** A verdict group's badge, its bar in the timeline, and what the legend calls it. */
const GROUP_STYLE: Record<VerdictGroup, { badge: string; bar: string; name: string }> = {
  good: { badge: 'badge-success', bar: 'fill-success', name: 'Easiest, or found the way on' },
  fine: { badge: 'badge-neutral', bar: 'fill-base-content/45', name: 'Another single' },
  detour: { badge: 'badge-warning', bar: 'fill-warning', name: 'Long way round, or a hint' },
  wrong: { badge: 'badge-error', bar: 'fill-error', name: 'Wrong digit' },
  other: { badge: 'badge-ghost', bar: 'fill-base-content/20', name: 'Erase, or not judged' },
};

/** Where the replay is: before move `position` (moves.length is the solved board), with a tip shown there or not. */
export interface ReplayAt {
  position: number;
  tip: ShownTip | null;
}

/**
 * The replay of the player's own solve, a move at a time: their board (and notes, from this
 * browser's log) before each move, what Pi says about it, and the tip being shown, if any. The
 * owner holds where it is, so lists elsewhere can take it to a moment.
 *
 * @param moments   marked on the scrubber, and stepped through with the moment buttons
 * @param tips      the tips as shown, so a tip's moment shows its tip
 * @param mistakes  the diagnosis of each wrong digit, by move
 * @param verdicts  how each move went (see {@link verdictOf}), for its badge, caption and bar
 * @param phases    the solve's opening, middle and finish, to shade the middle in the timeline
 * @param onBack    when set, a "Back to the list" button calls it (after a list's "Show")
 * @param onSolverStep  takes the player to the solver's step that placed a digit
 * @param keys      the arrow keys step through moves (off while a board elsewhere has them)
 */
export function SolveReplay({
  breakdown,
  moves,
  events,
  checks,
  withNotes,
  moments,
  tips,
  mistakes,
  verdicts,
  phases,
  at,
  onAt,
  playing,
  onPlaying,
  onBack,
  onSolverStep,
  keys = true,
}: {
  breakdown: PuzzleBreakdown;
  moves: readonly YourMove[];
  events: readonly LogEvent[];
  checks: readonly NotesCheck[];
  withNotes: boolean;
  moments: readonly Moment[];
  tips: readonly ShownTip[];
  mistakes: ReadonlyMap<number, MistakeDiagnosis>;
  verdicts: readonly MoveVerdict[];
  phases: readonly Phase[] | null;
  at: ReplayAt;
  onAt: (at: ReplayAt) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  onBack: (() => void) | null;
  onSolverStep: (step: number) => void;
  keys?: boolean;
}) {
  const { position, tip } = at;
  const end = moves.length;
  const move = position < end ? moves[position] : null;
  const board = useMemo(() => {
    const before = replayBoard(breakdown, moves, events, position);
    // The candidates as they could have been, when the tip's move needs them.
    return tip?.step.notes ? { ...before, notes: [...tip.step.notes] } : before;
  }, [breakdown, moves, events, position, tip]);
  const verdict = move ? verdicts[position] : null;
  const easier = move && verdict && !tip ? easierCell(move, verdict) : null;
  // Pointing at the easier move, for this move only.
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  const pointing = pointedAt === position && easier !== null;
  const highlight: BoardHighlight | null = tip
    ? stepHighlight(breakdown.size, tip.step)
    : move && pointing
      ? { area: [], pattern: [move.cell], blockers: [], target: easier }
      : move
        ? { area: [], pattern: [], blockers: [], target: move.cell }
        : null;
  const goTo = (p: number) => onAt({ position: Math.max(0, Math.min(end, p)), tip: null });
  const goToMoment = (m: Moment | null) => {
    if (!m) return;
    onPlaying(false);
    // A tip's moment shows the tip, as its "Show" does.
    onAt({ position: m.position, tip: m.kind === 'tip' ? (tips.find((t) => t.move === m.position) ?? null) : null });
  };
  const previousMoment = adjacentMoment(moments, position, -1);
  const nextMoment = adjacentMoment(moments, position, 1);

  // Stops by itself at the end.
  const running = playing && position < end;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => onAt({ position: Math.min(end, position + 1), tip: null }), PLAY_EVERY_MS);
    return () => window.clearTimeout(timer);
  }, [running, position, end, onAt]);

  useEffect(() => {
    if (!keys) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // The scrubber moves itself with the arrows; a text field has its own use for them.
      if (event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft' && position > 0) goTo(position - 1);
      else if (event.key === 'ArrowRight' && position < end) goTo(position + 1);
      else return;
      onPlaying(false);
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const shownTip = tip ? tipText(breakdown.size, tip, moves[tip.move]) : null;
  const solverStep = move && move.correct && move.digit !== 0 && !tip ? solverStepFor(breakdown.steps, move.cell, move.digit) : null;
  const kinds = new Set(moments.map((m) => m.kind));

  return (
    <section id="your-replay" className="grid scroll-mt-4 gap-3" aria-labelledby="your-replay-title">
      <h2 id="your-replay-title" className="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
        {move ? (
          <>
            <span className="tabular-nums">
              Move {position + 1} of {end}
            </span>
            <span className="tabular-nums">at {formatTime(move.t)}</span>
            {tip ? (
              <span className="badge badge-sm badge-primary gap-1">
                <Lightbulb className="size-3" aria-hidden="true" /> Tip: {strategyName(tip.step.strategy) ?? tip.step.strategy}
              </span>
            ) : (
              verdict && (
                <>
                  <span className={`badge badge-sm ${GROUP_STYLE[VERDICTS[verdict].group].badge}`}>{!move.correct && move.digit !== 0 ? `Wrong digit: ${VERDICTS[verdict].label.toLowerCase()}` : VERDICTS[verdict].label}</span>
                  {move.correct && move.strategy && verdict !== 'guessed' && verdict !== 'again' && (
                    <span className="badge badge-sm badge-outline">
                      {checks[position]?.unshown ? 'Guess or ' : ''}
                      {strategyName(move.strategy) ?? move.strategy}
                    </span>
                  )}
                </>
              )
            )}
          </>
        ) : (
          <span className="flex items-center gap-1.5">
            <Trophy className="size-4 text-success" aria-hidden="true" /> Solved
          </span>
        )}
        {onBack && (
          <button type="button" className="btn btn-plain btn-xs ml-auto" onClick={onBack}>
            <ArrowUp className="size-3.5" aria-hidden="true" /> Back to the list
          </button>
        )}
      </h2>
      <PiSays mood={move ? 'talk' : 'happy'}>
        <p aria-live="polite">
          {shownTip
            ? `${shownTip.lead} ${shownTip.move}`
            : move
              ? [moveCaption(breakdown.size, move, checks[position] ?? null, mistakes.get(position) ?? null), verdict && verdictText(breakdown.size, move, verdict)].filter(Boolean).join(' ')
              : 'And that was your solve.'}
        </p>
        {easier !== null && (
          <button type="button" className="btn btn-plain btn-xs mt-1 -ml-2" aria-pressed={pointing} onClick={() => setPointedAt(pointing ? null : position)}>
            <Crosshair className="size-3.5" aria-hidden="true" /> {pointing ? 'Back to your move' : 'Show the easier move'}
          </button>
        )}
        {shownTip?.lookFor && <p className="mt-1 text-sm">Look out for this: {shownTip.lookFor}</p>}
        {tip?.step.notes ? (
          <p className="mt-1 text-xs text-base-content/60">The notes are the candidates as they could have been then. The dashed cells lose candidates.</p>
        ) : (
          move && withNotes && !tip && <p className="mt-1 text-xs text-base-content/60">The notes are yours, as they were then.</p>
        )}
        {solverStep !== null && (
          <button type="button" className="btn btn-plain btn-xs mt-1 -ml-2" onClick={() => onSolverStep(solverStep)}>
            <Route className="size-3.5" aria-hidden="true" /> How the solver got this
          </button>
        )}
      </PiSays>
      <div className="flex justify-center">
        <Board state={board} onSelect={() => {}} highlight={highlight} />
      </div>
      <div className="grid gap-1.5">
        <Timeline moves={moves} verdicts={verdicts} phases={phases} position={position} onPick={(p) => { onPlaying(false); goTo(p); }} />
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-plain btn-sm btn-square" aria-label="Previous move" disabled={position === 0} onClick={() => { onPlaying(false); goTo(position - 1); }}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm btn-square"
            aria-label={running ? 'Pause the replay' : 'Play the replay'}
            onClick={() => {
              if (!running && position >= end) goTo(0);
              else if (tip) onAt({ position, tip: null });
              onPlaying(!running);
            }}
          >
            {running ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          </button>
          <button type="button" className="btn btn-plain btn-sm btn-square" aria-label="Next move" disabled={position === end} onClick={() => { onPlaying(false); goTo(position + 1); }}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <div className="grid grow gap-1">
            <input
              type="range"
              className="range range-primary range-sm w-full"
              min={0}
              max={end}
              value={position}
              aria-label="Replay position"
              aria-valuetext={move ? `Move ${position + 1} of ${end}` : 'Solved'}
              onChange={(e) => {
                onPlaying(false);
                goTo(Number(e.target.value));
              }}
            />
            {/* The moments, under the scrubber: the buttons below reach them too. */}
            <div className="relative mx-2 h-1.5" aria-hidden="true">
              {moments.map((m) => (
                <span
                  key={m.position}
                  className={`absolute top-0 size-1.5 -translate-x-1/2 rounded-full ${MOMENT_STYLE[m.kind].dot}`}
                  style={{ left: `${end > 0 ? (m.position / end) * 100 : 0}%` }}
                />
              ))}
            </div>
          </div>
        </div>
        {moments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              className="btn btn-plain btn-xs"
              disabled={previousMoment === null}
              aria-label={previousMoment ? `Previous moment: ${MOMENT_STYLE[previousMoment.kind].name}` : 'Previous moment'}
              onClick={() => goToMoment(previousMoment)}
            >
              <SkipBack className="size-3.5" aria-hidden="true" /> Previous moment
            </button>
            <ul className="flex flex-wrap justify-center gap-x-3 text-xs text-base-content/60" aria-hidden="true">
              {(Object.keys(MOMENT_STYLE) as MomentKind[])
                .filter((k) => kinds.has(k))
                .map((k) => (
                  <li key={k} className="flex items-center gap-1">
                    <span className={`size-1.5 rounded-full ${MOMENT_STYLE[k].dot}`} /> {MOMENT_STYLE[k].name.replace(/^an? /, '')}
                  </li>
                ))}
            </ul>
            <button
              type="button"
              className="btn btn-plain btn-xs"
              disabled={nextMoment === null}
              aria-label={nextMoment ? `Next moment: ${MOMENT_STYLE[nextMoment.kind].name}` : 'Next moment'}
              onClick={() => goToMoment(nextMoment)}
            >
              Next moment <SkipForward className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/** Taller than this many times the usual think, a bar is cut off (and marked): one long think doesn't flatten the rest. */
const BAR_CAP = 6;

/**
 * The solve at a glance, above the scrubber: a bar per move, as tall as the time before it and
 * coloured by how it went, with the middle (where the solver needed eliminations) marked along the top. A bar
 * takes the replay to its move. The scrubber and the buttons do the same from the keyboard, so the
 * chart itself is left out of the accessibility tree; each move's caption says what its bar shows.
 */
function Timeline({
  moves,
  verdicts,
  phases,
  position,
  onPick,
}: {
  moves: readonly YourMove[];
  verdicts: readonly MoveVerdict[];
  phases: readonly Phase[] | null;
  position: number;
  onPick: (position: number) => void;
}) {
  const n = moves.length;
  const sorted = useMemo(() => moves.map((m) => m.thinkMs).sort((a, b) => a - b), [moves]);
  if (n === 0) return null;
  const usual = sorted[Math.floor(sorted.length / 2)];
  const top = Math.max(1, Math.min(sorted[sorted.length - 1], usual * BAR_CAP));
  const H = 40;
  const W = 4;
  const middle = phases?.[1];
  const groups = new Set(verdicts.map((v) => VERDICTS[v].group));
  return (
    <div className="grid gap-1">
      <svg className="h-10 w-full" viewBox={`0 0 ${n * W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {/* The middle as a strip along the top, apart from the bars: it can be a single move wide. */}
        {middle && middle.to > middle.from && <rect x={middle.from * W} y={0} width={(middle.to - middle.from) * W} height={3} className="fill-base-content/70" />}
        {moves.map((m, i) => {
          const cut = m.thinkMs > top;
          const h = Math.max(2, (Math.min(m.thinkMs, top) / top) * (H - 6));
          const v = verdicts[i];
          return (
            <g key={i} className="cursor-pointer" onClick={() => onPick(i)}>
              <title>{`Move ${i + 1}: ${formatTime(m.thinkMs)} before it. ${VERDICTS[v].label}.`}</title>
              <rect x={i * W} y={0} width={W} height={H} className="fill-transparent" />
              <rect x={i * W + 0.5} y={H - h} width={W - 1} height={h} className={`${GROUP_STYLE[VERDICTS[v].group].bar} ${i === position ? '' : 'opacity-80'}`} />
              {cut && <rect x={i * W + 0.5} y={H - h} width={W - 1} height={1.5} className="fill-base-100" />}
            </g>
          );
        })}
        {position < n && <rect x={position * W} y={0} width={W} height={H} className="fill-none stroke-base-content" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      </svg>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-base-content/60" aria-hidden="true">
        {(Object.keys(GROUP_STYLE) as VerdictGroup[])
          .filter((g) => groups.has(g))
          .map((g) => (
            <li key={g} className="flex items-center gap-1">
              <svg className="size-2" viewBox="0 0 2 2">
                <rect width={2} height={2} rx={0.4} className={GROUP_STYLE[g].bar} />
              </svg>
              {GROUP_STYLE[g].name}
            </li>
          ))}
        {middle && middle.to > middle.from && (
          <li className="flex items-center gap-1">
            <span className="h-[3px] w-3 bg-base-content/70" /> Where the solver needed eliminations
          </li>
        )}
        <li>Height: time before the move</li>
      </ul>
    </div>
  );
}
