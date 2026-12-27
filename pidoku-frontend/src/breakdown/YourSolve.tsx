import { CircleX, Dumbbell, Eye, EyeOff, Lightbulb, MonitorSmartphone, Mountain, Play, Trophy, Undo2, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { BreakdownTip, PuzzleBreakdown, YourMove, YourSolveBreakdown } from '../api/client';
import { formatTime } from '../game/format';
import type { MoveLog } from '../game/moveLog';
import { strategyInfo, strategyName } from '../game/strategies';
import { DrillBoard } from '../practice/DrillBoard';
import { gradeLocally, LESSON_TECHNIQUES, placesDigits } from '../practice/practice';
import { Card } from '../ui/Card';
import {
  aTechnique,
  cellName,
  diagnoseMistake,
  digitsPlaced,
  doubledSlips,
  fixesText,
  hardSteps,
  mistakeText,
  momentsOf,
  moveKindOf,
  movesAsEvents,
  phasesOf,
  stuckLead,
  stuckMoments,
  techniqueLabel,
  timeOnFixes,
  tipDrill,
  tipsOf,
  tipText,
  totalThinkMs,
  tryText,
  wayOnText,
  type HardStep,
  type MistakeDiagnosis,
  type StuckMoment,
} from './breakdown';
import { SolveReplay, type ReplayAt } from './SolveReplay';

const WITH_LESSON = new Set(LESSON_TECHNIQUES.map((t) => t.strategy));

/** The least a think has to be to count as stuck, for an API that doesn't send the player's own `thresholdMs`. */
const STUCK_MIN_MS = 30_000;

/** Stuck moments listed, at most; the rest are marked in the replay. */
const MAX_STUCK_SHOWN = 3;

/**
 * A supporter's own solve set against the solver's (`yours` with its moves), built around where
 * they got stuck: a summary, their stuck moments (each to try on their own board before seeing a
 * way on), what the puzzle needed and how they got past it, their wrong digits, and a replay of the
 * solve (opened on demand, or by a "Show"). What we know is when each digit went in, not what the
 * player saw, so techniques are what a digit needed, never what the player used.
 *
 * @param local        this browser's log of the solve, which has the notes; without it (a log from
 *                     the account) the replay shows digits only
 * @param initialMove  where the replay opens (from the page's `?move`); past 0 it opens there
 * @param onMove       told where the replay is, for the page's `?move`
 * @param onSolverStep takes the player to the solver's step that placed a digit
 * @param notStuck     the times of the moves the player says they weren't stuck before
 * @param onNotStuck   told the time of another: "I wasn't stuck"
 * @param onPutBack    told they take them all back
 */
export function YourSolve({
  breakdown,
  yours,
  moves,
  local,
  initialMove = 0,
  onMove,
  onSolverStep,
  notStuck,
  onNotStuck,
  onPutBack,
}: {
  breakdown: PuzzleBreakdown;
  yours: YourSolveBreakdown;
  moves: YourMove[];
  local: MoveLog | null;
  initialMove?: number;
  onMove?: (position: number) => void;
  onSolverStep?: (step: number) => void;
  notStuck: readonly number[];
  onNotStuck: (t: number) => void;
  onPutBack: () => void;
}) {
  const events = useMemo(() => (yours.source === 'device' && local ? local.events : movesAsEvents(moves)), [yours.source, local, moves]);
  const withNotes = yours.source === 'device' && local !== null && !local.notesTruncated;
  const tips = useMemo(() => tipsOf(yours), [yours]);
  const mistakes = useMemo(() => {
    const by = new Map<number, MistakeDiagnosis>();
    moves.forEach((m, i) => {
      if (!m.correct && m.digit !== 0) by.set(i, diagnoseMistake(moves, i));
    });
    return by;
  }, [moves]);
  // The server's, when it sends them: the result screen's count goes by the same. It left out the
  // moves the player had said they weren't stuck before; any marked since are left out here.
  const stuck = useMemo(
    () => stuckMoments(moves, tips, yours.stuck?.moments ?? null).filter((s) => !notStuck.includes(moves[s.position].t)),
    [moves, tips, yours.stuck, notStuck],
  );
  // Time spent filling in notes across the board before each move (found in the notes sent, or kept with the solve).
  const notesMsAt = useMemo(() => {
    const by = new Map<number, number>();
    for (const pass of yours.notesPasses ?? []) by.set(pass.move, (by.get(pass.move) ?? 0) + pass.to - pass.from);
    return by;
  }, [yours.notesPasses]);
  const threshold = yours.stuck?.thresholdMs ?? STUCK_MIN_MS;
  const ranOut = stuck.filter((s) => s.elimination).length;
  const kinds = useMemo(() => {
    const stuckAt = new Set(stuck.map((s) => s.position));
    return moves.map((m, i) => moveKindOf(m, i, stuckAt));
  }, [moves, stuck]);
  const steps = useMemo(() => hardSteps(breakdown.techniques, moves), [breakdown.techniques, moves]);
  const phases = useMemo(() => phasesOf(breakdown, moves), [breakdown, moves]);
  const moments = useMemo(() => momentsOf(moves, stuck), [moves, stuck]);
  // The stuck moment being tried, and those whose way on is showing, by move.
  const [trying, setTrying] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
  const hintSteps = yours.hints?.length ?? 0;

  const [replayOpen, setReplayOpen] = useState(initialMove > 0);
  const [at, setAt] = useState<ReplayAt>(() => ({ position: Math.max(0, Math.min(moves.length, initialMove)), tip: null }));
  const [playing, setPlaying] = useState(false);
  // The list item a "Show" came from, to go back to.
  const [backTo, setBackTo] = useState<string | null>(null);
  // Bumped to scroll to the replay once it's on the page (it may only just have opened).
  const [toReplay, setToReplay] = useState(0);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  });
  useEffect(() => {
    onMoveRef.current?.(at.position);
  }, [at.position]);
  // Opened at a move (back from the solver's route, or a link): straight to the replay. Only where it
  // opened: `initialMove` comes from the address, which follows the replay, so going by its current
  // value would scroll back up at every move played.
  const [openedAt] = useState(initialMove);
  useEffect(() => {
    if (openedAt > 0) document.getElementById('your-replay')?.scrollIntoView({ block: 'start' });
  }, [openedAt]);
  useEffect(() => {
    if (toReplay > 0) document.getElementById('your-replay')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [toReplay]);

  const show = (position: number, from: string, tip: BreakdownTip | null = null) => {
    setPlaying(false);
    setAt({ position, tip });
    setBackTo(from);
    setReplayOpen(true);
    setToReplay((n) => n + 1);
  };
  const back = () => {
    if (backTo) document.getElementById(backTo)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setBackTo(null);
  };
  const toggleRevealed = (position: number) =>
    setRevealed((was) => {
      const next = new Set(was);
      if (!next.delete(position)) next.add(position);
      return next;
    });

  return (
    <>
      <Summary breakdown={breakdown} yours={yours} moves={moves} stuck={stuck.length} steps={steps} wrong={mistakes.size} hintSteps={hintSteps} notesMs={[...notesMsAt.values()].reduce((a, b) => a + b, 0)} />

      {moves.length > 0 && (
        <Card title={<><Lightbulb className="size-5 text-primary" aria-hidden="true" /> Where you got stuck</>}>
          {stuck.length === 0 ? (
            <p className="text-sm">No long stalls, hints or guesses: you kept moving all the way.</p>
          ) : (
            <ol className="grid gap-4" aria-label="Where you got stuck">
              {stuck.slice(0, MAX_STUCK_SHOWN).map((s) => (
                <StuckItem
                  key={s.position}
                  breakdown={breakdown}
                  stuck={s}
                  move={moves[s.position]}
                  trying={trying === s.position}
                  onTry={() => setTrying(trying === s.position ? null : s.position)}
                  revealed={revealed.has(s.position)}
                  onReveal={() => toggleRevealed(s.position)}
                  onNotStuck={() => onNotStuck(moves[s.position].t)}
                  onShow={(id) => show(s.position, id, s.tip)}
                />
              ))}
            </ol>
          )}
          {ranOut > 0 && (
            <p className="text-sm text-base-content/70">
              {ranOut === stuck.length ? (stuck.length === 1 ? 'It was' : 'All of them were') : `${ranOut} of them ${ranOut === 1 ? 'was' : 'were'}`} where the singles had run out and the board needed an elimination: a
              pattern in the candidates that rules some out.
            </p>
          )}
          {notStuck.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-base-content/70">
              {notStuck.length === 1 ? '1 moment' : `${notStuck.length} moments`} you said you weren&apos;t stuck at {notStuck.length === 1 ? "isn't" : "aren't"} counted.
              <button type="button" className="btn btn-plain btn-xs" onClick={onPutBack}>
                <Undo2 className="size-3.5" aria-hidden="true" /> Put {notStuck.length === 1 ? 'it' : 'them'} back
              </button>
            </p>
          )}
          {stuck.length > MAX_STUCK_SHOWN && (
            <p className="text-sm text-base-content/70">
              {stuck.length - MAX_STUCK_SHOWN === 1 ? '1 more is' : `${stuck.length - MAX_STUCK_SHOWN} more are`} marked in the replay.
            </p>
          )}
          {yours.notesKnown === false && stuck.some((s) => s.unstuck !== 'hint') && (
            <p className="text-sm text-base-content/70">We don&apos;t know when you filled in notes on this solve, so time you spent on that may be counted as being stuck.</p>
          )}
          <details className="text-xs text-base-content/60">
            <summary className="cursor-pointer">How this is worked out</summary>
            <p className="mt-1">
              Stuck is a think of {formatTime(threshold)} or more a digit (twice your usual, and 30 s at least), any digit after a hint, or a think as long that ended in a wrong digit the board still
              allowed. Digits written in a quick run were found together, so they share the think before them. Filling in notes across the board isn&apos;t being stuck, so that time is left out when
              we know when it was.
            </p>
            <p className="mt-1">
              We see when each digit went in, not what you were looking at. A way on is one the board offered then, the easiest the solver knows, and not the only one: you may have gotten there another way.
            </p>
          </details>
        </Card>
      )}

      <Card title={<><Mountain className="size-5 text-primary" aria-hidden="true" /> What it needed</>}>
        {steps.length === 0 ? (
          <p className="text-sm">Singles all the way: nothing past them.</p>
        ) : (
          <ul className="grid gap-2" aria-label="What it needed past the singles">
            {steps.map((step) => (
              <HardStepRow key={step.strategy} step={step} moves={moves} onShow={(position, id) => show(position, id)} />
            ))}
          </ul>
        )}
        {steps.length > 0 && (
          <p className="text-xs text-base-content/60">
            A digit needed a technique when the solver couldn't reach it from your board without one. That&apos;s what the board asked for, not necessarily how you saw it.
          </p>
        )}
      </Card>

      {mistakes.size > 0 && <Mistakes breakdown={breakdown} moves={moves} mistakes={mistakes} onShow={(position, id) => show(position, id)} />}

      {replayOpen ? (
        <SolveReplay
          breakdown={breakdown}
          moves={moves}
          events={events}
          withNotes={withNotes}
          moments={moments}
          stuck={stuck}
          notesMsAt={notesMsAt}
          mistakes={mistakes}
          kinds={kinds}
          phases={phases}
          at={at}
          onAt={setAt}
          playing={playing}
          onPlaying={setPlaying}
          onBack={backTo ? back : null}
          onSolverStep={(step) => onSolverStep?.(step)}
          keys={trying === null}
        />
      ) : (
        moves.length > 0 && (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-base-content/70">
                Every move of your solve, {moves.length === 1 ? '1 move' : `${moves.length} moves`}, with where you got stuck marked.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setReplayOpen(true)}>
                <Play className="size-4" aria-hidden="true" /> Watch your solve
              </button>
            </div>
          </Card>
        )
      )}
    </>
  );
}

/** The top: where the log came from, the solve in a line, what the player got past on their own, and time spent putting things right. */
function Summary({
  breakdown,
  yours,
  moves,
  stuck,
  steps,
  wrong,
  hintSteps,
  notesMs,
}: {
  breakdown: PuzzleBreakdown;
  yours: YourSolveBreakdown;
  moves: YourMove[];
  stuck: number;
  steps: readonly HardStep[];
  wrong: number;
  hintSteps: number;
  notesMs: number;
}) {
  const own = steps.filter((s) => s.outcome === 'own' && s.solver > 0).map((s) => strategyName(s.strategy) ?? s.strategy);
  const fixes = fixesText(timeOnFixes(moves));
  return (
    <Card>
      <p className="flex items-center gap-1.5 text-sm text-base-content/70">
        {yours.source === 'device' ? <MonitorSmartphone className="size-4 shrink-0" aria-hidden="true" /> : <UserRound className="size-4 shrink-0" aria-hidden="true" />}
        {yours.source === 'device'
          ? 'Your solve as this device recorded it.'
          : 'Your solve as your account kept it. Your notes stay on the device you solved on, so open this there to see them.'}
      </p>
      <p>
        {digitsPlaced(moves)} digits in {formatTime(totalThinkMs(moves))}, stuck {stuck === 0 ? 'never' : stuck === 1 ? 'once' : `${stuck} times`}, with{' '}
        {wrong === 1 ? '1 wrong digit' : `${wrong} wrong digits`}
        {hintSteps > 0 ? ` and ${hintSteps === 1 ? '1 hint step' : `${hintSteps} hint steps`}` : ''}.
      </p>
      {own.length > 0 && (
        <p className="flex items-start gap-1.5 text-sm">
          <Trophy className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span>
            You got past {own.length === 1 ? `the ${own[0]}` : `the ${own.slice(0, -1).join(', the ')} and the ${own[own.length - 1]}`} on your own
            {breakdown.hardestStrategy && own.includes(strategyName(breakdown.hardestStrategy) ?? '') ? ', the hardest thing in the puzzle' : ''}.
          </span>
        </p>
      )}
      {notesMs >= 5_000 && <p className="text-sm">{formatTime(notesMs)} of it went on filling in notes across the board, which doesn&apos;t count as being stuck.</p>}
      {fixes && <p className="text-sm">{fixes}</p>}
      {yours.partial && <p className="text-sm text-base-content/70">Part of this solve was on another device, so not every digit is here.</p>}
      {!yours.complete && <p className="text-sm text-base-content/70">Some of your later digits took too long to work out, so we don&apos;t know what they needed.</p>}
    </Card>
  );
}

/**
 * One place the player got stuck: how long and how they got going again, then (to try first, at the
 * longest few) their board from just before, and a way on with what to look out for and a lesson to practice it.
 */
function StuckItem({
  breakdown,
  stuck,
  move,
  trying,
  onTry,
  revealed,
  onReveal,
  onNotStuck,
  onShow,
}: {
  breakdown: PuzzleBreakdown;
  stuck: StuckMoment;
  move: YourMove;
  trying: boolean;
  onTry: () => void;
  revealed: boolean;
  onReveal: () => void;
  onNotStuck: () => void;
  onShow: (id: string) => void;
}) {
  const id = `stuck-${stuck.position}`;
  const { tip } = stuck;
  const drill = tip ? tipDrill(breakdown, tip) : null;
  const way = tip ? tipText(breakdown.size, tip, move).move : wayOnText(breakdown.size, move);
  const strategy = tip ? tip.step.strategy : (move.before?.easiest ?? null);
  const info = strategyInfo(strategy);
  return (
    <li id={id} className="grid scroll-mt-4 gap-2 text-sm">
      <p className="font-semibold">{stuckLead(breakdown.size, stuck, move)}</p>
      {stuck.elimination && <p className="text-base-content/70">The singles had run out: the board needed an elimination.</p>}
      <div className="flex flex-wrap gap-1">
        {drill && (
          <button type="button" className="btn btn-plain btn-xs" aria-expanded={trying} onClick={onTry}>
            {trying ? <X className="size-3.5" aria-hidden="true" /> : <Dumbbell className="size-3.5" aria-hidden="true" />} {trying ? 'Close' : 'Try it'}
          </button>
        )}
        {way && (
          <button type="button" className="btn btn-plain btn-xs" aria-expanded={revealed} onClick={onReveal}>
            {revealed ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />} {revealed ? 'Hide the way on' : 'Show a way on'}
          </button>
        )}
        <button type="button" className="btn btn-plain btn-xs" onClick={() => onShow(id)}>
          Show
        </button>
        {stuck.unstuck === 'found' && (
          <button type="button" className="btn btn-plain btn-xs" onClick={onNotStuck}>
            I wasn&apos;t stuck
          </button>
        )}
      </div>
      {tip && drill && trying && (
        <div className="grid gap-2 rounded-box border border-base-300 p-3">
          <p className="text-base-content/70">{tryText(tip, move)}</p>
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
      {revealed && way && (
        <div className="grid gap-1">
          <p>{way}</p>
          {strategy && info && (
            <p className="text-base-content/70">
              Look out for {aTechnique(strategy)}: {info.lookFor}
              {WITH_LESSON.has(strategy) && (
                <>
                  {' '}
                  <Link to={`/practice/${strategy}`} className="link link-primary">
                    Practice it
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const OUTCOME_TEXT: Record<HardStep['outcome'], string> = {
  own: 'You got past it on your own',
  hint: 'You got past it with a hint',
  guess: 'You got past it by guessing',
  notNeeded: "Your digits didn't need it: you went another way",
};

/** A technique the puzzle needed past the singles, how the player got past it, and a lesson when they didn't on their own. */
function HardStepRow({ step, moves, onShow }: { step: HardStep; moves: readonly YourMove[]; onShow: (position: number, id: string) => void }) {
  const id = `needed-${step.strategy}`;
  const name = step.solver > 0 ? techniqueLabel(step.strategy, step.solver) : (strategyName(step.strategy) ?? step.strategy);
  const think = step.position !== null ? moves[step.position].thinkMs : null;
  return (
    <li id={id} className="flex scroll-mt-4 items-start justify-between gap-2 text-sm">
      <span className="grid gap-0.5">
        <span className="flex items-center gap-1.5 font-semibold">
          {step.outcome === 'own' && <Trophy className="size-4 text-success" aria-hidden="true" />}
          {name}
        </span>
        <span className="text-base-content/70">
          {OUTCOME_TEXT[step.outcome]}
          {step.outcome === 'own' && think !== null ? `, ${formatTime(think)} before the digit that needed it` : ''}.
          {step.solver === 0 && " The solver's route didn't need it."}
          {step.outcome !== 'own' && WITH_LESSON.has(step.strategy) && (
            <>
              {' '}
              <Link to={`/practice/${step.strategy}`} className="link link-primary">
                Practice it
              </Link>
            </>
          )}
        </span>
      </span>
      {step.position !== null && (
        <button type="button" className="btn btn-plain btn-xs shrink-0" onClick={() => onShow(step.position!, id)}>
          Show
        </button>
      )}
    </li>
  );
}

/** The wrong digits: a slip or a guess, and how long each stayed, with a word on losing count of the doubled 1s and 5s. */
function Mistakes({
  breakdown,
  moves,
  mistakes,
  onShow,
}: {
  breakdown: PuzzleBreakdown;
  moves: readonly YourMove[];
  mistakes: ReadonlyMap<number, MistakeDiagnosis>;
  onShow: (position: number, id: string) => void;
}) {
  const doubled = doubledSlips(breakdown.size, moves, mistakes);
  return (
    <Card title={<><CircleX className="size-5 text-error" aria-hidden="true" /> Wrong digits</>}>
      <ol className="grid gap-2" aria-label="Wrong digits">
        {[...mistakes.entries()].map(([position, diagnosis]) => {
          const m = moves[position];
          const id = `wrong-${position}`;
          return (
            <MoveRow key={position} id={id} onShow={() => onShow(position, id)}>
              A {m.digit} in {cellName(breakdown.size, m.cell)} at {formatTime(m.t)}. {mistakeText(breakdown.size, m.digit, diagnosis)}
            </MoveRow>
          );
        })}
      </ol>
      {doubled > 0 && (
        <p className="text-sm text-base-content/70">
          {doubled === 1 ? 'One' : doubled} of these {doubled === 1 ? 'was a 1 or 5' : 'were 1s or 5s'} where both were already in. π has two of each, so it&apos;s easy to lose count: count to two before writing one.
        </p>
      )}
    </Card>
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
