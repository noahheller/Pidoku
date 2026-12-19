import { ChartNoAxesColumn, CircleX, Dumbbell, GitCompareArrows, Lightbulb, MonitorSmartphone, Pause, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PuzzleBreakdown, YourMove, YourSolveBreakdown } from '../api/client';
import {
  aTechnique,
  cellName,
  checkNotes,
  compareTechniques,
  diagnoseMistake,
  digitsPlaced,
  directShare,
  hardestNeeded,
  hintStepsOf,
  longestThinks,
  longThinkItems,
  mistakeText,
  momentsOf,
  movesAsEvents,
  neededPhrase,
  phasesOf,
  thinkByTechnique,
  timeLost,
  timeLostText,
  tipDrill,
  tipsForNotes,
  tipText,
  tookNotes,
  totalThinkMs,
  verdictOf,
  VERDICTS,
  type MistakeDiagnosis,
  type MoveVerdict,
  type Phase,
  type ShownTip,
  type TechniqueRow,
  type TechniqueTime,
  type TimeSplit,
} from '../game/breakdown';
import { gradeLocally, LESSON_TECHNIQUES, placesDigits } from '../game/practice';
import { formatTime } from '../game/format';
import type { MoveLog } from '../game/moveLog';
import { strategyName } from '../game/strategies';
import { Link } from 'react-router';
import { DrillBoard } from './DrillBoard';
import { SolveReplay, type ReplayAt } from './SolveReplay';
import { Card } from './SubPage';

const WITH_LESSON = new Set(LESSON_TECHNIQUES.map((t) => t.strategy));

/**
 * A supporter's own solve set against the solver's (`yours` with its moves): a headline beside the
 * solver's, a replay of their board with the moments worth stopping at marked, where they spent
 * longest (with tips), their wrong digits and hints, and their technique counts and time beside the
 * solver's. Each list item has a "Show" that takes the replay to the moment before it.
 *
 * @param local        this browser's log of the solve, which has the notes; without it (a log from
 *                     the account) the replay shows digits only
 * @param initialMove  where the replay opens (from the page's `?move`), else at the start
 * @param onMove       told where the replay is, for the page's `?move`
 * @param onSolverStep takes the player to the solver's step that placed a digit
 */
export function YourSolve({
  breakdown,
  yours,
  moves,
  local,
  initialMove = 0,
  onMove,
  onSolverStep,
}: {
  breakdown: PuzzleBreakdown;
  yours: YourSolveBreakdown;
  moves: YourMove[];
  local: MoveLog | null;
  initialMove?: number;
  onMove?: (position: number) => void;
  onSolverStep?: (step: number) => void;
}) {
  const events = useMemo(() => (yours.source === 'device' && local ? local.events : movesAsEvents(moves)), [yours.source, local, moves]);
  const withNotes = yours.source === 'device' && local !== null && !local.notesTruncated;
  const split = useMemo(() => thinkByTechnique(moves), [moves]);
  const thinks = useMemo(() => longestThinks(moves), [moves]);
  // Eliminations count for the player only once their notes show them: a lucky guess skips them.
  const checks = useMemo(() => checkNotes(breakdown, moves, withNotes ? events : null), [breakdown, moves, withNotes, events]);
  const counts = useMemo(() => compareTechniques(breakdown.techniques, moves, checks), [breakdown.techniques, moves, checks]);
  // A tip whose move the notes already show moves on to the solver's next (the server sees the
  // notes only when this browser sent them).
  const tips = useMemo(() => tipsForNotes(breakdown, yours.tips ?? [], moves, withNotes ? events : null), [breakdown, yours.tips, moves, withNotes, events]);
  const mistakes = useMemo(() => {
    const by = new Map<number, MistakeDiagnosis>();
    moves.forEach((m, i) => {
      if (!m.correct && m.digit !== 0) by.set(i, diagnoseMistake(breakdown, moves, events, i, withNotes));
    });
    return by;
  }, [breakdown, moves, events, withNotes]);
  const verdicts = useMemo(() => moves.map((m, i) => verdictOf(m, checks[i] ?? null, mistakes.get(i) ?? null)), [moves, checks, mistakes]);
  const lost = useMemo(() => timeLost(moves, verdicts), [moves, verdicts]);
  const phases = useMemo(() => phasesOf(breakdown, moves), [breakdown, moves]);
  const moments = useMemo(() => momentsOf(moves, tips, thinks), [moves, tips, thinks]);
  // The tip being tried, by its move.
  const [trying, setTrying] = useState<number | null>(null);
  const longest = useMemo(() => longThinkItems(moves, tips), [moves, tips]);
  const noNotes = withNotes && !tookNotes(events);
  const hinted = moves.flatMap((m, i) => (m.correct && hintStepsOf(m) > 0 ? [i] : []));
  const fixes = [...new Set([...mistakes.keys(), ...hinted])].sort((a, b) => a - b);
  const hintSteps = yours.hints?.length ?? 0;

  const [at, setAt] = useState<ReplayAt>(() => ({ position: Math.max(0, Math.min(moves.length, initialMove)), tip: null }));
  const [playing, setPlaying] = useState(false);
  // The list item a "Show" came from, to go back to.
  const [backTo, setBackTo] = useState<string | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  });
  useEffect(() => {
    onMoveRef.current?.(at.position);
  }, [at.position]);
  // Opened at a move (back from the solver's route, or a link): straight to the replay.
  useEffect(() => {
    if (initialMove > 0) document.getElementById('your-replay')?.scrollIntoView({ block: 'start' });
  }, [initialMove]);

  const show = (position: number, from: string, tip: ShownTip | null = null) => {
    setPlaying(false);
    setAt({ position, tip });
    setBackTo(from);
    document.getElementById('your-replay')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const back = () => {
    if (backTo) document.getElementById(backTo)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setBackTo(null);
  };

  return (
    <>
      <Headline breakdown={breakdown} yours={yours} moves={moves} verdicts={verdicts} lost={timeLostText(lost)} wrong={mistakes.size} hintSteps={hintSteps} />

      <SolveReplay
        breakdown={breakdown}
        moves={moves}
        events={events}
        checks={checks}
        withNotes={withNotes}
        moments={moments}
        tips={tips}
        mistakes={mistakes}
        verdicts={verdicts}
        phases={phases}
        at={at}
        onAt={setAt}
        playing={playing}
        onPlaying={setPlaying}
        onBack={backTo ? back : null}
        onSolverStep={(step) => onSolverStep?.(step)}
        keys={trying === null}
      />

      {longest.length > 0 && (
        <Card title={<>{tips.length > 0 ? <Lightbulb className="size-5 text-primary" aria-hidden="true" /> : <Pause className="size-5 text-primary" aria-hidden="true" />} Where you spent longest</>}>
          <ol className="grid gap-3">
            {longest.map(({ position, tip }) => {
              const m = moves[position];
              const id = `long-${position}`;
              const text = tip ? tipText(breakdown.size, tip, m) : null;
              // What to look out for, once per technique.
              const firstOfKind = tip !== null && longest.find((other) => other.tip?.step.strategy === tip.step.strategy)?.position === position;
              const needed = neededPhrase(m.strategy, m.direct);
              const drill = tip ? tipDrill(breakdown, tip) : null;
              return (
                <li key={position} id={id} className="grid scroll-mt-4 gap-1 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p>
                      {text ? (
                        <>
                          <span className="font-semibold">{text.lead}</span> {text.move}
                        </>
                      ) : (
                        <>
                          <span className="font-semibold tabular-nums">{formatTime(m.thinkMs)}</span> before the {m.digit} in {cellName(breakdown.size, m.cell)}
                          {needed && <>, which needed {needed}</>}.
                        </>
                      )}
                    </p>
                    <span className="flex shrink-0 gap-1">
                      {drill && (
                        <button type="button" className="btn btn-plain btn-xs" aria-expanded={trying === position} onClick={() => setTrying(trying === position ? null : position)}>
                          {trying === position ? <X className="size-3.5" aria-hidden="true" /> : <Dumbbell className="size-3.5" aria-hidden="true" />} {trying === position ? 'Close' : 'Try it'}
                        </button>
                      )}
                      <button type="button" className="btn btn-plain btn-xs" onClick={() => show(position, id, tip)}>
                        Show
                      </button>
                    </span>
                  </div>
                  {tip && drill && trying === position && (
                    <div className="mt-2 grid gap-2 rounded-box border border-base-300 p-3">
                      <p className="text-base-content/70">
                        Your board just before that {m.digit}{tip.step.notes ? ', with the candidates as they could have been' : ''}. Find {placesDigits(tip.step.strategy) ? 'a digit a single places' : aTechnique(tip.step.strategy)}.
                      </p>
                      <DrillBoard
                        def={drill.def}
                        strategy={tip.step.strategy}
                        area={tip.step.units}
                        keepNotes={drill.keepNotes}
                        hint={async () => tip.step}
                        initialHints={placesDigits(tip.step.strategy) ? 1 : 0}
                        grade={async (answer) => {
                          const verdict = gradeLocally(drill.moves, drill.def.solution ?? drill.def.board, answer);
                          return { verdict, move: verdict === 'CORRECT' ? tip.step : undefined };
                        }}
                        reveal={async () => tip.step}
                      />
                    </div>
                  )}
                  {tip && text?.lookFor && firstOfKind && (
                    <p className="text-base-content/70">
                      Look out for {aTechnique(tip.step.strategy)}: {text.lookFor}
                      {WITH_LESSON.has(tip.step.strategy) && (
                        <>
                          {' '}
                          <Link to={`/practice/${tip.step.strategy}`} className="link link-primary">
                            Practice it
                          </Link>
                        </>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {phases && <Phases phases={phases} moves={moves} verdicts={verdicts} onShow={(position) => show(position, 'your-phases')} />}

      {fixes.length > 0 && (
        <Card
          title={
            <>
              <CircleX className="size-5 text-error" aria-hidden="true" /> {mistakes.size === 0 ? 'Hints' : hinted.length === 0 ? 'Wrong digits' : 'Wrong digits and hints'}
            </>
          }
        >
          <ol className="grid gap-2">
            {fixes.map((position) => {
              const m = moves[position];
              const diagnosis = mistakes.get(position);
              const id = `fix-${position}`;
              return (
                <MoveRow key={position} id={id} onShow={() => show(position, id)}>
                  {diagnosis ? (
                    <>
                      A {m.digit} in {cellName(breakdown.size, m.cell)} at {formatTime(m.t)}. {mistakeText(breakdown.size, m.digit, diagnosis)}
                    </>
                  ) : (
                    <>
                      The {m.digit} in {cellName(breakdown.size, m.cell)} at {formatTime(m.t)}, after {hintStepsOf(m) === 1 ? 'a hint step' : `${hintStepsOf(m)} hint steps`}.
                    </>
                  )}
                </MoveRow>
              );
            })}
          </ol>
        </Card>
      )}

      {counts.length > 0 && (
        <Card title={<><GitCompareArrows className="size-5 text-primary" aria-hidden="true" /> Techniques: the solver and you</>}>
          <TechniqueBars rows={counts} times={split.techniques} />
          <OtherTime split={split} />
          {(!withNotes || noNotes) && counts.some((row) => row.maybe > 0) && (
            <p className="text-xs text-base-content/60">
              {noNotes
                ? "You didn't take notes this solve, so eliminations can't show as solid."
                : yours.source === 'device'
                  ? "Your notes stopped being recorded partway through this solve, so eliminations can't show as solid."
                  : "Your notes aren't on this device, so eliminations can't show as solid here. On the device you solved on, they can."}
            </p>
          )}
          <details className="text-xs text-base-content/60">
            <summary className="cursor-pointer">How these are counted</summary>
            <p className="mt-1">
              Each digit counts the single that placed it, and each elimination counts once, as the solver's steps do. Solid is what your digits and notes show. Striped is what your digits needed but your
              notes don't show: done in your head, or got past with a guess. Outlined is what went into digits after a hint. Taking a harder route than the solver shows up as more of a harder technique.
            </p>
            <p className="mt-1">Time is the time since your previous move, under what the board needed for each digit.</p>
          </details>
        </Card>
      )}
    </>
  );
}

/** The top of the comparison: where the log came from, the solve in a line, how it set against the solver's, and the time lost. */
function Headline({
  breakdown,
  yours,
  moves,
  verdicts,
  lost,
  wrong,
  hintSteps,
}: {
  breakdown: PuzzleBreakdown;
  yours: YourSolveBreakdown;
  moves: YourMove[];
  verdicts: readonly MoveVerdict[];
  lost: string | null;
  wrong: number;
  hintSteps: number;
}) {
  const hardest = hardestNeeded(moves);
  const share = directShare(moves);
  // Of the digits judged (from an API that says what the board offered), how many were the easiest move.
  const judged = verdicts.filter((v) => v === 'easiest' || v === 'single' || v === 'found' || v === 'ahead' || v === 'longWay');
  const easiest = judged.length > 0 ? judged.filter((v) => v === 'easiest' || v === 'found').length / judged.length : null;
  return (
    <Card>
      <p className="flex items-center gap-1.5 text-sm text-base-content/70">
        {yours.source === 'device' ? <MonitorSmartphone className="size-4 shrink-0" aria-hidden="true" /> : <UserRound className="size-4 shrink-0" aria-hidden="true" />}
        {yours.source === 'device'
          ? 'Your solve as this device recorded it.'
          : 'Your solve as your account kept it: digits only. Your notes stay on the device you solved on, so open this there to see them.'}
      </p>
      <p>
        {digitsPlaced(moves)} digits in {formatTime(totalThinkMs(moves))}, with {wrong === 1 ? '1 wrong digit' : `${wrong} wrong digits`}
        {hintSteps > 0 ? ` and ${hintSteps === 1 ? '1 hint step' : `${hintSteps} hint steps`}` : ''}.
      </p>
      {lost && <p className="text-sm">{lost}</p>}
      <dl className={`grid gap-2 text-sm grid-cols-2 ${easiest !== null ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        <Fact label="Hardest your digits needed">{strategyName(hardest) ?? 'Not known'}</Fact>
        <Fact label="Hardest the solver needed">{strategyName(breakdown.hardestStrategy) ?? 'Not known'}</Fact>
        {share !== null && <Fact label="Straight from the board">{Math.round(share * 100)}% of your digits</Fact>}
        {easiest !== null && <Fact label="The easiest move there was">{Math.round(easiest * 100)}% of your digits</Fact>}
      </dl>
      {yours.partial && <p className="text-sm text-base-content/70">Part of this solve was on another device, so not every digit is here.</p>}
      {!yours.complete && <p className="text-sm text-base-content/70">Some of your later digits took too long to work out, so they have no technique.</p>}
    </Card>
  );
}

const PHASE_NAMES: Record<Phase['name'], string> = { opening: 'Opening', middle: 'Middle', finish: 'Finish' };

/**
 * The solve in three parts, set by where the solver met its eliminations: the time each took, the
 * time a digit, and how its digits went. A part's "Show" takes the replay to its start.
 */
function Phases({ phases, moves, verdicts, onShow }: { phases: readonly Phase[]; moves: readonly YourMove[]; verdicts: readonly MoveVerdict[]; onShow: (position: number) => void }) {
  return (
    <Card title={<><ChartNoAxesColumn className="size-5 text-primary" aria-hidden="true" /> Part by part</>}>
      <ol id="your-phases" className="grid scroll-mt-4 gap-3">
        {phases.map((p) => {
          if (p.to <= p.from) return null;
          const about =
            p.name === 'opening'
              ? "Up to the solver's first elimination: the part it solves with singles only."
              : p.name === 'middle'
                ? `The tight spot, where the solver needed ${p.needed.map((s) => aTechnique(s)).join(' and ')}.`
                : 'After the solver made its last elimination.';
          const counts = new Map<MoveVerdict, number>();
          verdicts.slice(p.from, p.to).forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
          const shown = (['easiest', 'found', 'single', 'ahead', 'longWay', 'guessed', 'hinted', 'slip', 'wrongGuess'] as MoveVerdict[]).filter((v) => counts.has(v));
          return (
            <li key={p.name} className="flex items-start justify-between gap-2 text-sm">
              <div className="grid gap-0.5">
                <p>
                  <span className="font-semibold">{PHASE_NAMES[p.name]}</span>{' '}
                  <span className="tabular-nums">
                    {formatTime(p.thinkMs)} · {p.digits === 1 ? '1 digit' : `${p.digits} digits`}
                    {p.digits > 0 && <> · {formatTime(Math.round(p.thinkMs / p.digits))} a digit</>}
                  </span>
                </p>
                <p className="text-base-content/70">{about}</p>
                {shown.length > 0 && (
                  <p className="text-xs text-base-content/60">{shown.map((v) => `${VERDICTS[v].label} ${counts.get(v)}`).join(' · ')}</p>
                )}
              </div>
              {moves.length > 0 && (
                <button type="button" className="btn btn-plain btn-xs shrink-0" onClick={() => onShow(p.from)}>
                  Show
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-box bg-base-200 px-3 py-2">
      <dt className="text-xs text-base-content/60">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

/** Time not under a technique of the player's own: before wrong digits and erases, after hints, and digits not worked out. */
function OtherTime({ split }: { split: TimeSplit }) {
  const parts = [
    { bucket: split.fixing, label: 'wrong digits, erases and rewrites' },
    { bucket: split.hinted, label: 'digits after a hint' },
    { bucket: split.unknown, label: 'digits not worked out in time' },
  ].filter((p) => p.bucket.count > 0);
  if (parts.length === 0) return null;
  return (
    <p className="text-sm text-base-content/70">
      Also {parts.map((p, i) => `${i > 0 ? (i === parts.length - 1 ? ' and ' : ', ') : ''}${formatTime(p.bucket.thinkMs)} on ${p.label} (${p.bucket.count})`).join('')}.
    </p>
  );
}

/** Light primary with stripes: what the player's digits needed but their notes don't show. */
const MAYBE_STYLE = {
  backgroundColor: 'color-mix(in oklab, var(--color-primary) 18%, transparent)',
  backgroundImage: 'repeating-linear-gradient(135deg, color-mix(in oklab, var(--color-primary) 55%, transparent) 0 2px, transparent 2px 5px)',
};

/** Outlined: what went into digits after a hint. */
const HINTED_CLASS = 'box-border border-2 border-primary/60';

/**
 * The player's technique counts as bars beside the solver's: solid for what their digits and notes
 * show, striped for what their digits needed but their notes don't (in their head, or a guess),
 * outlined for what went into digits after a hint, and a tick at the solver's count. Each row has
 * its own scale, so an X-Wing or two isn't lost beside dozens of singles; the numbers beside it give
 * the counts, and the line under it the time the player's digits that needed it took.
 */
function TechniqueBars({ rows, times }: { rows: readonly TechniqueRow[]; times: readonly TechniqueTime[] }) {
  return (
    <>
      <ul className="grid gap-3" aria-label="How often you and the solver used each technique">
        {rows.map((row) => {
          const name = strategyName(row.strategy) ?? row.strategy;
          const total = row.you + row.maybe + row.hinted;
          const scale = Math.max(1, row.solver, total);
          const pct = (n: number) => `${(n / scale) * 100}%`;
          const label = `${name}: you ${row.you}${row.maybe > 0 ? `, and ${row.maybe} more your notes don't show` : ''}${row.hinted > 0 ? `, and ${row.hinted} after a hint` : ''}; the solver ${row.solver}`;
          const time = times.find((t) => t.strategy === row.strategy);
          return (
            <li key={row.strategy} className="grid gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span>{name}</span>
                <span className="tabular-nums text-base-content/70" aria-hidden="true">
                  You <span className={`text-base-content ${row.you !== row.solver ? 'font-semibold' : ''}`}>{row.you}</span>
                  {row.maybe > 0 && <> + {row.maybe} maybe</>}
                  {row.hinted > 0 && <> + {row.hinted} hinted</>} · Solver {row.solver}
                </span>
              </div>
              <div className="relative h-2.5 rounded-full bg-base-200" role="img" aria-label={label}>
                {total > 0 && (
                  <div className="absolute inset-y-0 left-0 flex overflow-hidden rounded-full" style={{ width: pct(total) }}>
                    <div className="h-full bg-primary" style={{ width: `${(row.you / total) * 100}%` }} />
                    <div className="h-full" style={{ ...MAYBE_STYLE, width: `${(row.maybe / total) * 100}%` }} />
                    <div className={`h-full rounded-r-full ${row.hinted > 0 ? HINTED_CLASS : ''}`} style={{ width: `${(row.hinted / total) * 100}%` }} />
                  </div>
                )}
                {row.solver > 0 && (
                  <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-base-content/80" style={{ left: `min(${pct(row.solver)}, calc(100% - 1px))` }} />
                )}
              </div>
              {time && (
                <p className="text-xs tabular-nums text-base-content/60">
                  {formatTime(Math.round(time.thinkMs / time.count))} a digit on average · {formatTime(time.thinkMs)} over {time.count === 1 ? '1 digit' : `${time.count} digits`}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/70" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-full bg-primary" /> In your digits and notes
        </li>
        {rows.some((r) => r.maybe > 0) && (
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-full" style={MAYBE_STYLE} /> Not in your notes: in your head, or a guess
          </li>
        )}
        {rows.some((r) => r.hinted > 0) && (
          <li className="flex items-center gap-1.5">
            <span className={`h-2.5 w-4 rounded-full ${HINTED_CLASS}`} /> After a hint
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-0.5 rounded-full bg-base-content/80" /> Solver
        </li>
      </ul>
    </>
  );
}

function MoveRow({ id, onShow, children }: { id: string; onShow: () => void; children: ReactNode }) {
  return (
    <li id={id} className="flex scroll-mt-4 items-start justify-between gap-2 text-sm">
      <span>{children}</span>
      <button type="button" className="btn btn-plain btn-xs shrink-0" onClick={onShow}>
        Show
      </button>
    </li>
  );
}
