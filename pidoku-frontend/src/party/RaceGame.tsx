import { Flag, Trophy } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { completeAttempt, fetchHint } from '../api/attempts';
import { ApiError } from '../api/http';
import { useAction } from '../api/useAction';
import { useLoad } from '../api/useLoad';
import { Board } from '../board/Board';
import { BoardLayout } from '../board/BoardLayout';
import { Controls } from '../board/Controls';
import { GameStats } from '../board/GameStats';
import { HintBox } from '../board/HintBox';
import { NumberPad } from '../board/NumberPad';
import { RulesHint } from '../board/RulesHint';
import { Shortcuts } from '../board/Shortcuts';
import { useGameKeys } from '../board/useGameKeys';
import { useHints } from '../board/useHints';
import { useLatest } from '../board/useLatest';
import { formatTime } from '../game/format';
import { gameReducer, newGame, toSaved, type GameAction } from '../game/game';
import { hintHighlight } from '../game/hints';
import { penaltyMs } from '../game/penalties';
import { solveOf } from '../play/attempt';
import { useMoveLog } from '../play/useMoveLog';
import { loadProgress, saveProgress } from '../storage/progress';
import { Failed, Loading } from '../ui/LoadStatus';
import { fetchRacePuzzle, reportRaceProgress, type PartyState, type RacePuzzle } from './api';
import { filledCorrectly, msSince, partyPuzzleDef } from './party';
import { PartyProgress } from './PartyMembers';
import { PartyPuzzleHeader } from './PartyPuzzleHeader';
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

function RaceBoard({ party, race, connection, onLeave }: { party: PartyState; race: RacePuzzle; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const [puzzle] = useState(() => partyPuzzleDef(code, race.position, race.puzzle));
  const [state, dispatch] = useReducer(gameReducer, puzzle, (p) => newGame(p, loadProgress(p.id)));
  const { mistakes, completed, rules, hintPenaltyMs } = state;
  const latest = useLatest(state);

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
    setPoll((c, signal) => reportRaceProgress(c, race.position, filledCorrectly(puzzle.givens, puzzle.solution!, latest.current.values), signal));
    return () => setPoll(null);
  }, [setPoll, race.position, puzzle, latest]);

  // A solve completes the attempt; the party then says the next puzzle is open.
  const { busy: sending, error: sendError, run } = useAction();
  const complete = useCallback(
    () => run(() => completeAttempt(race.attempt.id, solveOf(latest.current, currentLog())).then(refresh)),
    [run, race.attempt.id, refresh, latest, currentLog],
  );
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
  const hints = useHints({
    state,
    ask: (board, signal) => fetchHint(race.attempt.id, board, signal),
    onHint: (hint) => {
      syncClock();
      dispatch({ type: 'hinted', hintsUsed: hint.hintsUsed, hintPenaltyMs: hint.hintPenaltyMs });
    },
  });

  const now = useNow(1000, !completed);
  const elapsed = msSince(race.attempt.startedAt, now, offsetMs);

  const leave = () => {
    if (confirm('Give up this race? You can’t come back to it.')) onLeave();
  };

  return (
    <div className="grid gap-3">
      <PartyPuzzleHeader position={race.position} count={race.count} difficulty={puzzle.difficulty}>
        <GameStats
          className="text-base-content/70"
          elapsedMs={elapsed}
          timeTitle="Time on this puzzle"
          penaltyMs={penaltyMs(mistakes, hintPenaltyMs)}
          penaltyNote="added for mistakes and hints"
          mistakes={mistakes}
        />
      </PartyPuzzleHeader>
      {sending && <Loading />}
      {sendError && <Failed message={sendError} onRetry={complete} />}
      <BoardLayout board={<Board state={state} onSelect={onSelect} highlight={hints.hint && hintHighlight(rules, hints.hint)} />}>
        <HintBox hints={hints} hintPenaltyMs={hintPenaltyMs} />
        <NumberPad state={state} dispatch={play} />
        <Controls state={state} dispatch={play} restart={false} onHint={hints.request} hintBusy={hints.busy} />
        <PartyProgress party={party} />
        <button type="button" className="btn btn-ghost btn-sm w-fit text-base-content/70" onClick={leave}>
          <Flag className="size-4" aria-hidden="true" /> Give up
        </button>
        <RulesHint rules={rules} />
      </BoardLayout>
      {!completed && <Shortcuts />}
    </div>
  );
}
