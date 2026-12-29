import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { PuzzleDef } from '../game/puzzleFile';
import { puzzlePath, type OnPlay, type OpenedPuzzle } from '../play/opening';
import { clearProgress, clearResult } from '../storage/progress';
import { addRecent } from './recent';
import { loadRecentPuzzles, saveRecentPuzzles } from './storage';

/**
 * This browser's Recent list, and opening a puzzle, which puts it there. The oldest drop off it, with
 * their saved progress (but a daily's is kept: it's what marks today's cards as solved).
 */
export function useRecentPuzzles(): { recent: PuzzleDef[]; play: OnPlay } {
  const [recent, setRecent] = useState(loadRecentPuzzles);
  const navigate = useNavigate();
  const play: OnPlay = (puzzle, { replay = false, notice = null, timeToBeat = null } = {}) => {
    const { list, dropped } = addRecent(recent, puzzle);
    setRecent(list);
    saveRecentPuzzles(list);
    for (const old of dropped) {
      if (old.dailyDate) continue;
      clearProgress(old.id);
      clearResult(old.id);
    }
    void navigate(puzzlePath(puzzle), { state: { puzzle, replay, notice, timeToBeat } satisfies OpenedPuzzle });
  };
  return { recent, play };
}
