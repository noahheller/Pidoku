import { CircleX, MonitorSmartphone, Mountain, Play, Trophy, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLatest } from '../board/useLatest';
import { formatTime } from '../game/format';
import type { MoveLog } from '../game/moveLog';
import { strategyName } from '../game/strategies';
import { hasLesson } from '../practice/practice';
import { Card } from '../ui/Card';
import type { BreakdownTip, PuzzleBreakdown, YourMove, YourSolveBreakdown } from './api';
import { diagnoseMistake, doubledSlips, mistakeText, type MistakeDiagnosis } from './mistakes';
import { digitsPlaced, fixesText, hardSteps, phasesOf, timeOnFixes, totalThinkMs, type HardStep } from './moves';
import { momentsOf, moveKindOf, movesAsEvents } from './replay';
import { SolveReplay, type ReplayAt } from './SolveReplay';
import { stuckMoments } from './stuck';
import { StuckMoments } from './StuckMoments';
import { tipsOf } from './tips';
import { cellName, techniqueLabel } from './wording';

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
  const kinds = useMemo(() => {
    const stuckAt = new Set(stuck.map((s) => s.position));
    return moves.map((m, i) => moveKindOf(m, i, stuckAt));
  }, [moves, stuck]);
  const steps = useMemo(() => hardSteps(breakdown.techniques, moves), [breakdown.techniques, moves]);
  const phases = useMemo(() => phasesOf(breakdown, moves), [breakdown, moves]);
  const moments = useMemo(() => momentsOf(moves, stuck), [moves, stuck]);
  // The stuck moment being tried: its board has the keys then, not the replay.
  const [trying, setTrying] = useState<number | null>(null);
  const hintSteps = yours.hints?.length ?? 0;

  const [replayOpen, setReplayOpen] = useState(initialMove > 0);
  const [at, setAt] = useState<ReplayAt>(() => ({ position: Math.max(0, Math.min(moves.length, initialMove)), tip: null }));
  const [playing, setPlaying] = useState(false);
  // The list item a "Show" came from, to go back to.
  const [backTo, setBackTo] = useState<string | null>(null);
  // Bumped to scroll to the replay once it's on the page (it may only just have opened).
  const [toReplay, setToReplay] = useState(0);
  const tellMove = useLatest(onMove);
  useEffect(() => {
    tellMove.current?.(at.position);
  }, [at.position, tellMove]);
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

  return (
    <>
      <Summary breakdown={breakdown} yours={yours} moves={moves} stuck={stuck.length} steps={steps} wrong={mistakes.size} hintSteps={hintSteps} notesMs={[...notesMsAt.values()].reduce((a, b) => a + b, 0)} />

      {moves.length > 0 && (
        <StuckMoments
          breakdown={breakdown}
          yours={yours}
          moves={moves}
          stuck={stuck}
          trying={trying}
          onTry={setTrying}
          notStuck={notStuck}
          onNotStuck={onNotStuck}
          onPutBack={onPutBack}
          onShow={show}
        />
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
          {step.outcome !== 'own' && hasLesson(step.strategy) && (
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
