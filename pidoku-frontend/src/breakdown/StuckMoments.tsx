import { Dumbbell, Eye, EyeOff, Lightbulb, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatTime } from '../game/format';
import { strategyInfo } from '../game/strategies';
import { DrillBoard } from '../practice/DrillBoard';
import { gradeLocally, hasLesson, placesDigits } from '../practice/practice';
import { Card } from '../ui/Card';
import type { BreakdownTip, PuzzleBreakdown, YourMove, YourSolveBreakdown } from './api';
import { stuckLead, wayOnText, type StuckMoment } from './stuck';
import { tipDrill, tipText, tryText } from './tips';
import { aTechnique } from './wording';

/** The least a think has to be to count as stuck, for an API that doesn't send the player's own `thresholdMs`. */
const STUCK_MIN_MS = 30_000;

/** Stuck moments listed, at most; the rest are marked in the replay. */
const MAX_STUCK_SHOWN = 3;

interface StuckMomentsProps {
  breakdown: PuzzleBreakdown;
  yours: YourSolveBreakdown;
  moves: readonly YourMove[];
  /** Longest first. */
  stuck: readonly StuckMoment[];
  /** The one whose board is open to try, by move. */
  trying: number | null;
  onTry: (position: number | null) => void;
  /** The times of the moves the player says they weren't stuck before. */
  notStuck: readonly number[];
  onNotStuck: (t: number) => void;
  onPutBack: () => void;
  /** Takes the replay to a move, from the list item `from`, with a tip or without. */
  onShow: (position: number, from: string, tip: BreakdownTip | null) => void;
}

/** Where the player got stuck: the longest few, each to try on their own board before seeing a way on. */
export function StuckMoments({ breakdown, yours, moves, stuck, trying, onTry, notStuck, onNotStuck, onPutBack, onShow }: StuckMomentsProps) {
  // Those whose way on is showing, by move.
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
  const threshold = yours.stuck?.thresholdMs ?? STUCK_MIN_MS;
  const ranOut = stuck.filter((s) => s.elimination).length;
  const toggleRevealed = (position: number) =>
    setRevealed((was) => {
      const next = new Set(was);
      if (!next.delete(position)) next.add(position);
      return next;
    });

  return (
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
              onTry={() => onTry(trying === s.position ? null : s.position)}
              revealed={revealed.has(s.position)}
              onReveal={() => toggleRevealed(s.position)}
              onNotStuck={() => onNotStuck(moves[s.position].t)}
              onShow={(id) => onShow(s.position, id, s.tip)}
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
              {hasLesson(strategy) && (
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
