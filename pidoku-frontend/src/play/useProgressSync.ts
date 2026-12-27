import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { saveProgress } from '../api/attempts';
import { toSaved, type GameState, type SavedProgress } from '../game/game';
import { boardChanged, SYNC_INTERVAL_MS } from './sync';

/** The clock has to move this far before a board that hasn't changed is worth sending again. */
const MIN_CLOCK_CHANGE_MS = 5_000;

interface SyncOptions {
  state: GameState;
  latest: RefObject<GameState>;
  /** The board is on screen and the puzzle unfinished. */
  running: boolean;
  /** The server's id for the attempt; nothing is sent before it has one. */
  attemptId: RefObject<number | null>;
}

/**
 * Saves the unfinished board to the server, so it follows the player to another device (see sync.ts): at most
 * every {@link SYNC_INTERVAL_MS} while they play, and right away when the page is hidden or closed or they
 * leave the game (with `keepalive`, so it survives the tab closing). Only puzzles from the API.
 */
export function useProgressSync({ state, latest, running, attemptId }: SyncOptions): void {
  const { values, notes, mistakes } = state;
  const active = running && state.puzzle.apiId !== undefined;
  const lastSent = useRef<SavedProgress | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(
    (keepalive: boolean) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const id = attemptId.current;
      if (id === null || latest.current.completed) return;
      const board = toSaved(latest.current);
      const elapsedMs = Math.round(board.elapsedMs);
      if (!boardChanged(lastSent.current, board) && Math.abs(elapsedMs - (lastSent.current?.elapsedMs ?? 0)) < MIN_CLOCK_CHANGE_MS) return;
      lastSent.current = { ...board, elapsedMs };
      saveProgress(id, { values: board.values, notes: board.notes, mistakes: board.mistakes, activeMs: elapsedMs, autoNotesUsed: board.autoNotesUsed ?? false }, keepalive).catch(() => {
        // Offline or signed out: this browser still has it, and the next save tries again.
        lastSent.current = null;
      });
    },
    [attemptId, latest],
  );

  // A move schedules a save, which picks up every move made before it goes.
  useEffect(() => {
    if (!active || timer.current) return;
    timer.current = setTimeout(() => send(false), SYNC_INTERVAL_MS);
  }, [active, values, notes, mistakes, send]);

  useEffect(() => {
    if (!active) return;
    const onHide = () => {
      if (document.visibilityState === 'hidden') send(true);
    };
    const onPageHide = () => send(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      // Leaving the game (or solving it, when this sends nothing).
      send(true);
    };
  }, [active, send]);
}
