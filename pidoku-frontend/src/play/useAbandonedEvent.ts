import { useEffect, type RefObject } from 'react';
import { recordEvent } from '../api/events';
import type { GameState } from '../game/game';
import type { PuzzleDef } from '../game/puzzleFile';
import { EMPTY } from '../game/rules';

/** Leaving sooner than this is a puzzle opened by accident, not one given up on. */
const MIN_PLAYED_MS = 5_000;

/**
 * Records an `abandoned` analytics event when the player leaves an unfinished API puzzle (back to Puzzles, or
 * closing the tab): how far they got. They may come back to it; the event says where people stop, not that
 * they never return.
 */
export function useAbandonedEvent({ puzzle, running, latest }: { puzzle: PuzzleDef; running: boolean; latest: RefObject<GameState> }): void {
  useEffect(() => {
    if (!running || puzzle.apiId === undefined) return;
    const { apiId: puzzleId, givens, dailyDate } = puzzle;
    let recorded = false;
    const record = (keepalive: boolean) => {
      const { values, mistakes, elapsedMs, completed } = latest.current;
      if (recorded || completed || elapsedMs < MIN_PLAYED_MS) return;
      recorded = true;
      const filled = values.filter((v, i) => v !== EMPTY && givens[i] === EMPTY).length;
      const empty = values.filter((v) => v === EMPTY).length;
      recordEvent('abandoned', { puzzleId, detail: { filled, empty, activeMs: Math.round(elapsedMs), mistakes, daily: dailyDate !== undefined } }, keepalive);
    };
    const onPageHide = () => record(true);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      record(false);
    };
  }, [running, puzzle, latest]);
}
