import { CircleAlert, CircleCheck, Eye, Lightbulb, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { errorMessage, type ExplainedMove, type UnitRef } from '../api/client';
import { gameReducer, type GameAction } from '../game/game';
import { cellsOfUnits } from '../game/hints';
import { actionForKey } from '../game/keys';
import { answerOf, asShown, boardSteps, drillGame, placesDigits, PRACTICE_HINTS, practiceHint, techniqueNoun, verdictMessage, whyNot, type DrillAnswer, type DrillBoardDef, type Verdict } from '../game/practice';
import { EMPTY } from '../game/rules';
import { strategyName } from '../game/strategies';
import { moveHighlight, notesAfter } from '../practice/lessons';
import { Board } from './Board';
import { Controls } from './Controls';
import { NumberPad } from './NumberPad';
import { PiSays, type PiMood } from './PiGuide';

interface DrillBoardProps {
  def: DrillBoardDef;
  strategy: string;
  /** Checks an answer: here for a lesson, on the server for a drill. The move comes with a correct one. */
  grade: (answer: DrillAnswer) => Promise<{ verdict: Verdict; move?: ExplainedMove }>;
  /** Gives up and gets the move to learn from (null if there's none to show). */
  reveal: () => Promise<ExplainedMove | null>;
  /** The drill is finished: solved, or given up on. */
  onFinished?: (solved: boolean) => void;
  /**
   * Where to look: the move's rows, columns and boxes. Shaded for the techniques that work on
   * notes, so the player looks for the pattern there rather than across a board full of notes.
   * Singles don't use it: their boards are just digits, as in a game.
   */
  area?: readonly UnitRef[] | null;
  /** Hint `level` (1 or 2): the move to hint towards. Locally for a lesson; the server records it for a drill. */
  hint: (level: number) => Promise<ExplainedMove>;
  /** Hints shown from the start: those already looked at, for a drill picked up again, or a lesson's free first one. */
  initialHints?: number;
  /**
   * Show the notes even for a single: a combo's single is found on the notes the technique before
   * it left, not on the digits alone.
   */
  keepNotes?: boolean;
  /** Cells to keep outlined (dashed) while playing: a combo's single marks the cells the technique just cleared. */
  cleared?: readonly number[];
}

type Status =
  | { kind: 'playing'; message: string | null }
  | { kind: 'busy' }
  | { kind: 'done'; solved: boolean; move: ExplainedMove | null }
  | { kind: 'failed'; message: string };

/** The technique of the move found: a combo's single may be a different single from the solver's. */
function doneName(move: ExplainedMove | null, fallback: string): string {
  return move ? techniqueNoun(strategyName(move.strategy) ?? move.strategy) : fallback;
}

/**
 * A "find the move" board: the digits are fixed, and the player finds one move the technique makes.
 * A single's board is just digits (written with Notes off, answered straight away); the other
 * techniques' boards have the solver's notes, the area to look in shaded, and candidates taken out
 * with Notes on and sent with Check. A wrong answer puts the board back as it was, so the player
 * can try again or give up with Show me.
 */
export function DrillBoard({ def, strategy, grade, reveal, onFinished, area = null, hint, initialHints = 0, keepNotes = false, cleared = [] }: DrillBoardProps) {
  const start = useMemo(() => (keepNotes ? def : asShown(def, strategy)), [def, strategy, keepNotes]);
  const [state, dispatch] = useReducer(gameReducer, start, (d) => drillGame(d, strategy, keepNotes));
  const [status, setStatus] = useState<Status>({ kind: 'playing', message: null });
  const name = techniqueNoun(strategyName(strategy) ?? strategy);
  const playing = status.kind === 'playing' || status.kind === 'failed';
  const removal = answerOf(start, state.values, state.notes);
  const lookIn = !placesDigits(strategy) && area && area.length > 0 ? area : null;
  const [hints, setHints] = useState<{ level: number; move: ExplainedMove } | null>(null);
  const [hintBusy, setHintBusy] = useState(initialHints > 0);
  const shownHint = hints ? practiceHint(strategy, hints.move, hints.level, def.size) : null;

  const fetchHint = useCallback(
    (level: number) => {
      hint(level)
        .then((move) => setHints({ level, move }))
        .catch((e: unknown) => setStatus({ kind: 'failed', message: errorMessage(e) }))
        .finally(() => setHintBusy(false));
    },
    [hint],
  );
  const askHint = (level: number) => {
    setHintBusy(true);
    fetchHint(level);
  };

  // A drill picked up again shows the hints the player had already seen (asking again is free),
  // and a lesson board for a technique that places a digit starts with its first.
  // hintBusy starts out true for it. Only once: `hint` is a new function on every render of the
  // page, and asking again after the drill is finished would get a 409 in place of the result.
  const replayed = useRef(false);
  useEffect(() => {
    if (replayed.current || initialHints === 0) return;
    replayed.current = true;
    fetchHint(Math.min(initialHints, PRACTICE_HINTS));
  }, [initialHints, fetchHint]);

  const reset = useCallback(() => {
    dispatch({ type: 'load', progress: { values: start.board, notes: start.notes, mistakes: 0, elapsedMs: 0, completed: false } });
  }, [start]);

  /** Shows the move on the board: its digit written, or its candidates taken out. */
  const show = useCallback(
    (move: ExplainedMove | null) => {
      if (!move) return;
      const values = [...start.board];
      if (move.cell !== null && move.digit !== null) values[move.cell] = move.digit;
      dispatch({ type: 'load', progress: { values, notes: notesAfter(start.notes, move), mistakes: 0, elapsedMs: 0, completed: false } });
    },
    [start],
  );

  const submit = useCallback(
    (answer: DrillAnswer) => {
      setStatus({ kind: 'busy' });
      grade(answer)
        .then(({ verdict, move }) => {
          if (verdict === 'CORRECT') {
            show(move ?? null);
            setStatus({ kind: 'done', solved: true, move: move ?? null });
            onFinished?.(true);
          } else {
            reset();
            const why = answer.kind === 'place' ? whyNot(def.size, def.board, answer.cell, answer.digit) : null;
            setStatus({ kind: 'playing', message: verdictMessage(verdict, answer, strategyName(strategy) ?? strategy, why) });
          }
        })
        .catch((e: unknown) => setStatus({ kind: 'failed', message: errorMessage(e) }));
    },
    [grade, show, reset, onFinished, strategy, def],
  );

  const giveUp = () => {
    setStatus({ kind: 'busy' });
    reveal()
      .then((move) => {
        show(move);
        setStatus({ kind: 'done', solved: false, move });
        onFinished?.(false);
      })
      .catch((e: unknown) => setStatus({ kind: 'failed', message: errorMessage(e) }));
  };

  // A digit written into an empty cell is the answer: it's checked rather than placed.
  const play = useCallback(
    (action: GameAction) => {
      if (!playing) return;
      const cell = state.selected;
      if (action.type === 'input' && !(action.asNote ?? state.notesMode) && cell !== null && def.board[cell] === EMPTY) {
        submit({ kind: 'place', cell, digit: action.digit });
        return;
      }
      if (status.kind === 'playing' && status.message) setStatus({ kind: 'playing', message: null });
      dispatch(action);
    },
    [playing, state.selected, state.notesMode, def, submit, status],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const action = actionForKey(event, state.rules);
      if (action && action.type !== 'restart') {
        event.preventDefault();
        play(action);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.rules, play]);

  const mood: PiMood =
    status.kind === 'done'
      ? status.solved
        ? 'happy'
        : 'talk'
      : status.kind === 'failed' || (status.kind === 'playing' && status.message)
        ? 'oops'
        : shownHint
          ? 'think'
          : 'talk';

  const highlight =
    status.kind === 'done' && status.move
      ? moveHighlight(def.size, status.move)
      : shownHint
        ? shownHint.highlight
        : lookIn
          ? { area: cellsOfUnits(state.rules, lookIn), pattern: [], blockers: [], target: null }
          : cleared.length > 0
            ? { area: [], pattern: [], blockers: [], target: null, cleared: [...cleared] }
            : null;

  return (
    <div className="grid gap-3">
      <PiSays mood={mood}>
        <div className="grid gap-2 text-sm">
          <div aria-live="polite">
            {status.kind === 'done' ? (
              <div className="grid gap-1">
                <p className="flex items-start gap-1.5 font-semibold">
                  {status.solved ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : <Eye className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />}
                  {status.solved ? `That's the ${doneName(status.move, name)}.` : `Here's the ${doneName(status.move, name)}.`}
                </p>
                {status.move && <p>{status.move.text}</p>}
              </div>
            ) : status.kind === 'failed' ? (
              <p role="alert" className="flex items-start gap-1.5 text-error">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {status.message}
              </p>
            ) : status.kind === 'playing' && status.message ? (
              <p role="alert" className="flex items-start gap-1.5">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" /> {status.message}
              </p>
            ) : (
              <ol aria-label="What to do" className="grid list-decimal gap-0.5 pl-4">
                {boardSteps(strategy, lookIn, state.notesMode, keepNotes).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </div>
          {shownHint && status.kind !== 'done' && (
            <section role="status" aria-label="Hint" className="flex items-start gap-1.5 rounded-field bg-warning/10 p-2">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                <span className="font-semibold">
                  Hint {hints!.level} of {PRACTICE_HINTS}:
                </span>{' '}
                {shownHint.text}{' '}
                <span className="text-base-content/70">{hints!.level < PRACTICE_HINTS ? 'Tap Hint again to get closer.' : 'Still stuck? Show me gives you the move.'}</span>
              </p>
            </section>
          )}
        </div>
      </PiSays>

      <div className="flex flex-wrap items-start justify-center gap-6">
        <Board state={state} onSelect={(i) => playing && dispatch({ type: 'select', index: i })} highlight={highlight} />
        <div className="grid w-full gap-4 sm:w-[min(100%,360px)]">
          {playing || status.kind === 'busy' ? (
            <>
              <NumberPad state={state} dispatch={play} />
              <Controls
                state={state}
                dispatch={play}
                restart={false}
                onHint={() => askHint((hints?.level ?? 0) + 1)}
                hintBusy={hintBusy}
                hintDisabled={status.kind === 'busy' || (hints?.level ?? 0) >= PRACTICE_HINTS}
                hintTitle={`Up to ${PRACTICE_HINTS} hints, each a step closer to the move. Free, but a drill solved after one doesn't count as first try.`}
              />
              <div className="flex flex-wrap gap-2">
                {!placesDigits(strategy) && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => removal?.kind === 'remove' && submit(removal)}
                    disabled={status.kind === 'busy' || removal?.kind !== 'remove'}
                  >
                    {status.kind === 'busy' ? <span className="loading loading-spinner loading-xs" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
                    Check{removal?.kind === 'remove' ? ` (${removal.eliminations.length} removed)` : ''}
                  </button>
                )}
                <button type="button" className="btn btn-plain btn-sm" onClick={giveUp} disabled={status.kind === 'busy'}>
                  <Eye className="size-4" aria-hidden="true" /> Show me
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
