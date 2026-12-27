import { CircleX, Flag, Timer, Trophy } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { completeAttempt, fetchHint } from '../api/attempts';
import { ApiError, errorMessage } from '../api/http';
import { useLoad } from '../api/useLoad';
import { Board } from '../board/Board';
import { Controls } from '../board/Controls';
import { HintPanel, RulesHint, Shortcuts, type HintView } from '../board/gameParts';
import { NumberPad } from '../board/NumberPad';
import { useGameKeys } from '../board/useGameKeys';
import { formatPenalty, formatTime } from '../game/format';
import { gameReducer, isMistake, newGame, toSaved, type GameAction } from '../game/game';
import { hintHighlight, hintUsed } from '../game/hints';
import { placementsOf } from '../game/moveLog';
import { penaltyMs } from '../game/penalties';
import { useMoveLog } from '../play/useMoveLog';
import { loadProgress, saveProgress } from '../storage/progress';
import { Failed, Loading } from '../ui/LoadStatus';
import { fetchRacePuzzle, reportRaceProgress, type PartyState, type RacePuzzle } from './api';
import { filledCorrectly, msSince, partyPuzzleDef } from './party';
import { PartyProgress } from './PartyMembers';
import { useNow } from './useNow';
import type { PartyConnection } from './useParty';

/**
 * A member's race: their puzzles one after another, each opening once the one before is solved,
 * with everyone's standings beside the board. The server times it from the party's start, so
 * the clock here is the wall clock and never pauses; there's no restart.
 */
export function RaceGame({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const me = party.members.find((m) => m.you);
  const count = party.difficulties.length;
  const position = Math.min((me?.solved ?? 0) + 1, count);
  const done = me !== undefined && (me.rank !== null || me.solved >= count);

  if (!me || me.left) {
    return (
      <RaceLayout party={party}>
        <p className="text-base-content/70">You left this race. The others are still going.</p>
      </RaceLayout>
    );
  }
  if (done) {
    return (
      <RaceLayout party={party}>
        <div role="status" className="alert alert-soft alert-success">
          <Trophy className="size-5" aria-hidden="true" />
          <span>
            You finished in <span className="font-semibold tabular-nums">{me.totalMs !== null ? formatTime(me.totalMs) : '…'}</span>. Waiting for the others…
          </span>
        </div>
      </RaceLayout>
    );
  }
  return <RacePosition key={position} party={party} position={position} connection={connection} onLeave={onLeave} />;
}

function RaceLayout({ party, children }: { party: PartyState; children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-md gap-4">
      {children}
      <PartyProgress party={party} />
    </div>
  );
}

function RacePosition({ party, position, connection, onLeave }: { party: PartyState; position: number; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const { state, reload } = useLoad(`race-${code}-${position}`, (signal) => fetchRacePuzzle(code, position, signal));
  // Asked a moment before the start (this device's clock is ahead): try again shortly.
  const early = state.status === 'failed' && state.error instanceof ApiError && state.error.status === 425;
  useEffect(() => {
    if (!early) return;
    const timer = setTimeout(reload, 1000);
    return () => clearTimeout(timer);
  }, [early, reload]);

  if (state.status === 'loading' || early) return <Loading />;
  if (state.status === 'failed') return <Failed message={state.message} onRetry={reload} />;
  return <RaceBoard party={party} race={state.value} connection={connection} onLeave={onLeave} />;
}

type Completing = { status: 'idle' } | { status: 'sending' } | { status: 'failed'; message: string };

function RaceBoard({ party, race, connection, onLeave }: { party: PartyState; race: RacePuzzle; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const [puzzle] = useState(() => partyPuzzleDef(code, race.position, race.puzzle));
  const [state, dispatch] = useReducer(gameReducer, puzzle, (p) => newGame(p, loadProgress(p.id)));
  const { values, mistakes, completed, rules, hintPenaltyMs } = state;
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  // Kept in this browser, so a reload carries on with the same board.
  useEffect(() => {
    saveProgress(puzzle.id, toSaved(state));
  }, [puzzle.id, state]);

  // The game's clock follows the race's (the wall clock from the start), brought up to date before
  // every move, so the move log below is timed as the race was.
  const { setPoll, refresh, offsetMs } = connection;
  const clock = useRef(state.elapsedMs);
  const syncClock = useCallback(() => {
    const now = msSince(race.attempt.startedAt, Date.now(), offsetMs);
    if (now <= clock.current) return;
    dispatch({ type: 'tick', ms: now - clock.current });
    clock.current = now;
  }, [race.attempt.startedAt, offsetMs]);

  // The solve's digits, as any game logs them, under the party's puzzle: the share code isn't known
  // until the party has finished, when PartyResults carries the solve over to the puzzle (see
  // party/party.ts carriedRaceSolve). Before the completion below, so the solving digit is in it.
  const { current: currentLog } = useMoveLog({ shareCode: puzzle.id, state, ready: true });

  // While the board is up, every poll reports how far the player has got.
  useEffect(() => {
    setPoll((c, signal) => {
      const { values: v } = stateRef.current;
      return reportRaceProgress(c, race.position, filledCorrectly(puzzle.givens, puzzle.solution!, v), signal);
    });
    return () => setPoll(null);
  }, [setPoll, race.position, puzzle]);

  // A solve completes the attempt; the party then says the next puzzle is open.
  const [completing, setCompleting] = useState<Completing>({ status: 'idle' });
  const complete = useCallback(() => {
    const { values: grid, mistakes: wrong, autoNotesUsed } = stateRef.current;
    // The digits go along, as from any game: the server keeps them for a supporter's breakdown.
    const log = currentLog();
    const placed = log ? placementsOf(log.events) : {};
    setCompleting({ status: 'sending' });
    completeAttempt(race.attempt.id, { grid, mistakes: wrong, autoNotesUsed, ...placed })
      .then(() => {
        setCompleting({ status: 'idle' });
        refresh();
      })
      .catch((e: unknown) => setCompleting({ status: 'failed', message: errorMessage(e) }));
  }, [race.attempt.id, refresh, currentLog]);
  useEffect(() => {
    if (!completed) return;
    const timer = setTimeout(complete, 0);
    return () => clearTimeout(timer);
  }, [completed, complete]);

  const play = useCallback(
    (action: GameAction) => {
      syncClock();
      dispatch(action);
    },
    [syncClock],
  );
  useGameKeys(rules, !completed, play);
  const onSelect = useCallback((index: number) => dispatch({ type: 'select', index }), []);

  // Hints work as in any game, with their time added to the race.
  const [hint, setHint] = useState<HintView | null>(null);
  const [hintNotice, setHintNotice] = useState<{ values: number[]; message: string } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const askForHint = useCallback(() => {
    const current = stateRef.current;
    if (current.completed) return;
    if (current.values.some((_, i) => isMistake(current, i))) {
      setHintNotice({ values: current.values, message: 'Fix the red digits first: a hint works from what’s on the board.' });
      return;
    }
    setHintBusy(true);
    fetchHint(race.attempt.id, { values: current.values, notes: current.notes })
      .then((received) => {
        syncClock();
        dispatch({ type: 'hinted', hintsUsed: received.hintsUsed, hintPenaltyMs: received.hintPenaltyMs });
        setHint({ values: current.values, hint: received });
        setHintNotice(null);
      })
      .catch((e: unknown) => setHintNotice({ values: current.values, message: errorMessage(e) }))
      .finally(() => setHintBusy(false));
  }, [race.attempt.id, syncClock]);
  const boardHasMistake = values.some((_, i) => isMistake(state, i));
  const acted = hint !== null && hintUsed(rules, hint.hint, hint.values, values, puzzle.solution!);
  const shownNotice = hintNotice && hintNotice.values === values && !completed ? hintNotice : null;
  const shownHint = !hint || completed || acted || boardHasMistake ? null : hint;

  const now = useNow(1000, !completed);
  const elapsed = msSince(race.attempt.startedAt, now, offsetMs);
  const penalty = penaltyMs(mistakes, hintPenaltyMs);

  const leave = () => {
    if (confirm('Give up this race? You can’t come back to it.')) onLeave();
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="flex-1 text-lg font-bold">
          Puzzle {race.position} of {race.count}
          <span className="ml-2 badge badge-outline badge-sm font-semibold text-base-content/70">{puzzle.difficulty}</span>
        </h2>
        <div className="flex gap-4 text-base-content/70 tabular-nums" aria-live="off">
          <span className="flex items-center gap-1" title="Time on this puzzle">
            <Timer className="size-4 shrink-0" aria-hidden="true" /> {formatTime(elapsed)}
          </span>
          {penalty > 0 && (
            <span className="-ml-3 text-warning" title="Penalty">
              {formatPenalty(penalty)}
              <span className="sr-only"> added for mistakes and hints</span>
            </span>
          )}
          <span className="flex items-center gap-1" title="Mistakes">
            <CircleX className="size-4 shrink-0" aria-hidden="true" /> {mistakes}
          </span>
        </div>
      </div>
      {completing.status === 'sending' && <Loading />}
      {completing.status === 'failed' && <Failed message={completing.message} onRetry={complete} />}
      <div className="flex flex-wrap items-start justify-center gap-6">
        <Board state={state} onSelect={onSelect} highlight={shownHint ? hintHighlight(rules, shownHint.hint) : null} />
        <div className="grid w-full gap-4 sm:w-[min(100%,360px)]">
          {shownNotice ? (
            <HintPanel key="notice" message={shownNotice.message} hintPenaltyMs={hintPenaltyMs} onClose={() => setHintNotice(null)} />
          ) : (
            shownHint && <HintPanel key={shownHint.hint.hintsUsed} hint={shownHint.hint} hintPenaltyMs={hintPenaltyMs} onClose={() => setHint(null)} />
          )}
          <NumberPad state={state} dispatch={play} />
          <Controls state={state} dispatch={play} restart={false} onHint={askForHint} hintBusy={hintBusy} />
          <PartyProgress party={party} />
          <button type="button" className="btn btn-ghost btn-sm w-fit text-base-content/70" onClick={leave}>
            <Flag className="size-4" aria-hidden="true" /> Give up
          </button>
          <RulesHint rules={rules} />
        </div>
      </div>
      {!completed && <Shortcuts />}
    </div>
  );
}
