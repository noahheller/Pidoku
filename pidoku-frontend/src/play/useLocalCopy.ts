import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { toSaved, type GameState, type SavedProgress } from '../game/game';
import { loadProgress, saveProgress } from '../storage/progress';

/**
 * Keeps the game in this browser as it's played, once it's `ready`: nothing is saved before Start, or the start
 * screen would be skipped next time. It's stamped with when its board (not just the clock) last changed here,
 * to tell it from a newer copy saved on another device (see sync.ts).
 *
 * @returns the copy as it is now
 */
export function useLocalCopy({ state, latest, ready }: { state: GameState; latest: RefObject<GameState>; ready: boolean }): () => SavedProgress {
  const { puzzle, values, notes, mistakes, elapsedMs, completed, autoNotesUsed, hintsUsed, hintPenaltyMs, notesMode } = state;
  // 0 for a board never touched in this browser.
  const [changedAtFirst] = useState(() => loadProgress(puzzle.id)?.savedAt ?? 0);
  const changedAt = useRef(changedAtFirst);
  // Compared by identity, so React running the effect again (StrictMode) doesn't count as a change.
  const lastBoard = useRef({ values, notes, mistakes });
  useEffect(() => {
    const last = lastBoard.current;
    if (last.values === values && last.notes === notes && last.mistakes === mistakes) return;
    lastBoard.current = { values, notes, mistakes };
    changedAt.current = Date.now();
  }, [values, notes, mistakes]);

  useEffect(() => {
    if (ready) saveProgress(puzzle.id, { values, notes, mistakes, elapsedMs, completed, autoNotesUsed, hintsUsed, hintPenaltyMs, notesMode, savedAt: changedAt.current });
  }, [ready, puzzle.id, values, notes, mistakes, elapsedMs, completed, autoNotesUsed, hintsUsed, hintPenaltyMs, notesMode]);

  return useCallback(() => toSaved(latest.current, changedAt.current), [latest]);
}
