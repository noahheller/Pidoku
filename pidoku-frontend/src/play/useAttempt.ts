import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject } from 'react';
import { fetchHint, startAttempt, type Attempt } from '../api/attempts';
import { recordCompletion } from '../api/completions';
import { flushEvents } from '../api/events';
import { ApiError } from '../api/http';
import type { GameAction, GameState, SavedProgress } from '../game/game';
import type { Hint } from '../game/hints';
import type { PuzzleDef } from '../game/puzzleFile';
import { loadResult, saveResult } from '../storage/progress';
import { recordedAs, solveOf, type Recorded } from './attempt';
import { newerOnServer } from './sync';
import type { MoveLogControls } from './useMoveLog';

interface AttemptOptions {
  puzzle: PuzzleDef;
  /** Under way: past the start screen, if the puzzle has one. */
  ready: boolean;
  completed: boolean;
  /** Played before and being started over: restart the server's clock on any unfinished attempt. */
  replay: boolean;
  latest: RefObject<GameState>;
  dispatch: Dispatch<GameAction>;
  log: MoveLogControls;
  /** The game as this browser has it (see useLocalCopy). */
  localCopy: () => SavedProgress;
}

export interface AttemptControls {
  recorded: Recorded;
  /** The board was brought in from another device. */
  synced: boolean;
  /** The server's id for the attempt, once it has started. */
  id: RefObject<number | null>;
  /** The next hint for this board, unless the player restarts first (`signal`). */
  hint: (board: { values: number[]; notes: number[] }, signal: AbortSignal) => Promise<Hint>;
  /** The player restarted, which resets the timer on screen: the server's clock starts again too. */
  restart: () => void;
}

/**
 * Records the game on the server, for puzzles that came from the API. The attempt starts when the puzzle is
 * under way unsolved (the API hands back the unfinished one if there is one, so reopening doesn't restart its
 * clock) and completes when the puzzle is solved in this visit.
 *
 * A failed start is ignored: the game plays the same when the API or sign-in is unavailable, it just isn't
 * recorded. A failed completion is sent again later (see api/completions.ts).
 *
 * Call it after {@link useMoveLog}: effects run in order, so the solving digit is in the log when it's read here.
 */
export function useAttempt({ puzzle, ready, completed, replay, latest, dispatch, log, localCopy }: AttemptOptions): AttemptControls {
  const { id: puzzleId, apiId } = puzzle;
  const { current: currentLog, markSync } = log;
  const [recorded, setRecorded] = useState<Recorded>(() => {
    const saved = loadResult(puzzleId);
    return saved ? { status: 'recorded', ...saved } : { status: 'none' };
  });
  const [synced, setSynced] = useState(false);
  /** The latest start, which gives null if it failed. Null itself before one, and once its solve is on its way. */
  const starting = useRef<Promise<Attempt | null> | null>(null);
  const id = useRef<number | null>(null);
  // Only the first start of a replay restarts the clock; later ones (StrictMode's second run of the
  // effect) carry on that attempt.
  const restartOnStart = useRef(replay);
  /** The server counts hints, also ones taken on another device. */
  const takeHintTotals = useCallback(({ hintsUsed, hintPenaltyMs }: Attempt) => dispatch({ type: 'hinted', hintsUsed, hintPenaltyMs }), [dispatch]);

  useEffect(() => {
    if (apiId === undefined || !ready || completed) return;
    const restart = restartOnStart.current;
    restartOnStart.current = false;
    const start = startAttempt(apiId, restart).catch(() => null);
    starting.current = start;
    const live = { current: true };
    void start.then((attempt) => {
      if (!attempt || !live.current) return;
      id.current = attempt.id;
      takeHintTotals(attempt);
      // Signed in now, so any analytics waiting for an account can go.
      void flushEvents();
      // Played on another device since this browser last saved: carry on from there.
      const remote = restart ? null : newerOnServer(localCopy(), attempt);
      if (remote) {
        markSync();
        dispatch({ type: 'load', progress: remote });
        setSynced(true);
      }
    });
    return () => {
      live.current = false;
    };
  }, [apiId, ready, completed, dispatch, localCopy, markSync, takeHintTotals]);

  useEffect(() => {
    const started = starting.current;
    if (!completed || !started) return;
    starting.current = null;
    const activeMs = Math.round(latest.current.elapsedMs);
    setRecorded({ status: 'saving' });
    void recordCompletion(started, { ...solveOf(latest.current, currentLog()), activeMs }).then((sent) => {
      const result = recordedAs(sent, activeMs);
      if (result.status === 'recorded') saveResult(puzzleId, { elapsedMs: result.elapsedMs, late: result.late });
      setRecorded(result);
    });
  }, [completed, puzzleId, latest, currentLog]);

  const hint = useCallback(async (board: { values: number[]; notes: number[] }, signal: AbortSignal) => {
    // Waits for the latest start: the attempt may still be starting (Hint pressed straight after
    // opening the puzzle), or a restart still on its way, which the server must see first.
    const attempt = await starting.current;
    // Restarted meanwhile: the new attempt would be charged for a hint on the old board.
    signal.throwIfAborted();
    const attemptId = attempt?.id ?? id.current;
    if (attemptId === null) throw new ApiError('Hints need the Pidoku server, which couldn’t be reached when this puzzle started.', null);
    return fetchHint(attemptId, board, signal);
  }, []);

  const restart = useCallback(() => {
    if (apiId === undefined) return;
    const start = startAttempt(apiId, true).catch(() => null);
    starting.current = start;
    // A daily keeps its hints, and one may have been charged for without its answer getting here.
    void start.then((attempt) => {
      if (attempt && starting.current === start) takeHintTotals(attempt);
    });
    setSynced(false);
  }, [apiId, takeHintTotals]);

  return { recorded, synced, id, hint, restart };
}
