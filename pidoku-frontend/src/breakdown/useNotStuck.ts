import { useState } from 'react';
import type { MoveLog } from '../game/moveLog';
import type { PuzzleBreakdown } from './api';
import { markNotStuck, takeBackNotStuck } from './notStuck';
import { logBody } from './solveLog';
import { loadNotStuck } from './storage';

/**
 * The moves of a solve the player says they weren't stuck before ("I wasn't stuck"), by their times:
 * the ones known when the page opened, and what's said since. The breakdown came without them; any
 * marked since are left out by YourSolve. The page keeps them, as YourSolve comes and goes with its tab.
 *
 * @param local    this browser's log of the solve, sent along when it's the one the breakdown is about
 * @param onAnswer takes the newer breakdown once they're put back: it has those moments again, with their ways on
 * @param onReload fetches the breakdown again, when putting them back couldn't be sent
 */
export function useNotStuck(
  breakdown: PuzzleBreakdown,
  local: MoveLog | null,
  onAnswer: (breakdown: PuzzleBreakdown) => void,
  onReload: () => void,
): { notStuck: readonly number[]; mark: (t: number) => void; putBack: () => void } {
  const { shareCode, yours } = breakdown;
  const [notStuck, setNotStuck] = useState<readonly number[]>(() => yours?.notStuck ?? loadNotStuck(shareCode)?.times ?? []);
  const sentLog = (withNotes: boolean) => (yours?.source === 'device' ? logBody(local, withNotes) : null);

  const mark = (t: number) => {
    setNotStuck((was) => [...was, t]);
    // Not sent (offline, say): this browser remembers it, and sends it with the next breakdown.
    markNotStuck(shareCode, t, sentLog(false)).catch(() => {});
  };
  const putBack = () => {
    setNotStuck([]);
    takeBackNotStuck(shareCode, notStuck, sentLog(true)).then((answer) => {
      // Any marked on another device meanwhile are still left out.
      setNotStuck(answer.yours?.notStuck ?? []);
      onAnswer(answer);
    }, onReload);
  };
  return { notStuck, mark, putBack };
}
