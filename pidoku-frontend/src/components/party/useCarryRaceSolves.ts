import { useEffect } from 'react';
import type { PartyState } from '../../api/client';
import { carriedRaceSolve, partyPuzzleId } from '../../game/party';
import { moveFinishedSolve } from '../../game/solveHistory';
import { clearProgress, loadProgress, saveProgress, saveResult } from '../../game/storage';

/**
 * Once a race has finished and its puzzles' share codes are out, files the player's solves of them
 * (kept in this browser under the party while racing) under the puzzles themselves: the board and
 * result, and the move log. Opening one from Recent or the results' links then shows its result and
 * "Compare with the solver" rather than a fresh board. Done once: the party's copy goes after.
 */
export function useCarryRaceSolves(party: PartyState): void {
  const { code, mode, shareCodes, members } = party;
  const splits = members.find((m) => m.you)?.splits;
  useEffect(() => {
    if (mode !== 'race') return;
    shareCodes.forEach((shareCode, i) => {
      const from = partyPuzzleId(code, i + 1);
      const carried = carriedRaceSolve(loadProgress(from), splits?.find((s) => s.position === i + 1));
      if (!carried) return;
      const to = `api-${shareCode}`;
      saveProgress(to, carried.progress);
      saveResult(to, carried.result);
      clearProgress(from);
      void moveFinishedSolve(from, shareCode);
    });
  }, [code, mode, shareCodes, splits]);
}
