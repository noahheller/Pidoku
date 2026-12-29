import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../game/game';
import { appendEvents, diffEvents, emptyLog, hintEvent, isUntouched, lastBoard, RESTART, type Board, type LogEvent, type MoveLog } from '../game/moveLog';
import { discardOpenSolve, finishSolve, loadOpenSolve, saveOpenSolve } from '../storage/solveHistory';

/** Unsaved events past this are written to IndexedDB right away. */
const SAVE_EVERY = 20;

export interface MoveLogControls {
  /** The log so far, or null when this game isn't logged. */
  current: () => MoveLog | null;
  /** The next board change arrived from another device: it's logged as such, not as moves. */
  markSync: () => void;
  /**
   * The player restarted: a daily's log carries on with a marker (its clock does too), any other
   * starts over. So does a daily already solved, whose solve is kept as finished.
   */
  restarted: (daily: boolean) => void;
}

interface Snapshot extends Board {
  hintsUsed: number;
}

/**
 * Logs the game as it's played (game/moveLog.ts) into this browser's solve history
 * (storage/solveHistory.ts): from the first board once the puzzle is under way, a diff for every
 * change after that, saved every few moves, when the tab is hidden and when the game is left, and
 * kept as the puzzle's finished solve once it's solved. Only puzzles from the API (with a share code)
 * are logged, and not ones already solved when opened until they're restarted.
 *
 * Call it before the effect that records the completion: effects run in order, so the solving digit
 * is in the log by the time that effect reads `current()`.
 */
export function useMoveLog({ shareCode, state, ready }: { shareCode: string | undefined; state: GameState; ready: boolean }): MoveLogControls {
  const [solvedWhenOpened, setSolvedWhenOpened] = useState(state.completed);
  const enabled = shareCode !== undefined && !solvedWhenOpened;
  // What's been logged so far. Until the saved log has loaded, only this visit's events.
  const log = useRef<MoveLog>(emptyLog());
  const loaded = useRef(false);
  const finished = useRef(false);
  const unsaved = useRef(0);
  const previous = useRef<Snapshot | null>(null);
  const syncNext = useRef(false);
  // The game clock and hint steps as of the last render, for a restart.
  const clock = useRef(0);
  const hints = useRef(0);
  const givens = state.puzzle.givens;

  const save = useCallback(() => {
    if (!enabled || !loaded.current || finished.current || unsaved.current === 0) return;
    unsaved.current = 0;
    void saveOpenSolve(shareCode, log.current);
  }, [enabled, shareCode]);

  const finish = useCallback(() => {
    finished.current = true;
    if (loaded.current) void finishSolve(shareCode!, log.current);
  }, [shareCode]);

  const { values, notes, hintsUsed, elapsedMs, completed } = state;
  // Runs on every clock tick too; most find nothing changed, which costs one pass over the cells.
  useEffect(() => {
    clock.current = elapsedMs;
    hints.current = hintsUsed;
    if (!enabled || !ready || finished.current) return;
    const now: Snapshot = { values, notes, hintsUsed };
    const before = previous.current;
    previous.current = now;
    if (before === null) {
      // The first board: picks up the saved log, if this browser has one, under this visit's events.
      const start: Board = { values, notes };
      const startedAt = elapsedMs;
      void loadOpenSolve(shareCode).then((saved) => {
        let base = saved ? { events: saved.events, notesTruncated: saved.notesTruncated, partial: saved.partial } : emptyLog();
        // Whatever the board has that the saved log didn't see played (another device, or play
        // from before logging began) comes in as synced, not as moves.
        if (saved || !isUntouched(start, givens)) {
          const from = saved ? lastBoard(saved.events, givens) : { values: givens, notes: givens.map(() => 0) };
          // Timed now, where this browser picks up: the next digit's think starts here (see placementsOf).
          base = appendEvents(base, diffEvents(from, start, Math.max(saved?.events.at(-1)?.[0] ?? 0, startedAt), true));
        }
        log.current = appendEvents(base, log.current.events);
        loaded.current = true;
        if (finished.current) void finishSolve(shareCode, log.current);
        else {
          unsaved.current += 1;
          save();
        }
      });
      return;
    }
    const events: LogEvent[] = diffEvents(before, now, elapsedMs, syncNext.current);
    syncNext.current = false;
    const hint = hintEvent(before.hintsUsed, hintsUsed, elapsedMs);
    if (hint) events.push(hint);
    if (events.length === 0) return;
    log.current = appendEvents(log.current, events);
    unsaved.current += events.length;
    if (completed) finish();
    else if (unsaved.current >= SAVE_EVERY) save();
  }, [enabled, ready, shareCode, values, notes, hintsUsed, elapsedMs, completed, givens, save, finish]);

  // Saved when the tab is hidden (it may never come back) and when the game is left.
  useEffect(() => {
    if (!enabled) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      save();
    };
  }, [enabled, save]);

  const current = useCallback(() => (enabled ? log.current : null), [enabled]);
  const markSync = useCallback(() => {
    syncNext.current = true;
  }, []);
  const restarted = useCallback(
    (daily: boolean) => {
      if (shareCode === undefined) return;
      const marker: LogEvent = [clock.current, -1, RESTART, 0];
      if (daily && enabled && !finished.current) {
        log.current = appendEvents(log.current, [marker]);
        return;
      }
      // A fresh start: the next board (the givens) begins a new log. A daily's clock carries on,
      // so its log starts at the marker, and its hint steps carry on too.
      log.current = daily ? appendEvents(emptyLog(), [marker]) : emptyLog();
      previous.current = { values: givens, notes: givens.map(() => 0), hintsUsed: daily ? hints.current : 0 };
      unsaved.current = 0;
      if (loaded.current) void discardOpenSolve(shareCode);
      // Solved before (here, or already when opened): this solve is logged afresh, and the
      // earlier one stays kept as finished until this one replaces it.
      finished.current = false;
      if (!enabled) {
        // Nothing saved to load for a puzzle that was solved when opened.
        loaded.current = true;
        setSolvedWhenOpened(false);
      }
    },
    [enabled, shareCode, givens],
  );

  return { current, markSync, restarted };
}
