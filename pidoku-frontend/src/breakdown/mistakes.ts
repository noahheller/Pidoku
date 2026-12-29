import { formatTime } from '../game/format';
import { EMPTY, rulesFor } from '../game/rules';
import type { MoveMistake, YourMove } from './api';

/** The player's wrong digits: why each was wrong, as far as anyone can tell, and how long it stayed. */

/**
 * Why a wrong digit went in (the server's answer), and how long it stayed.
 *
 * @property stayedMs     until it was erased or written over; null if the log doesn't have that
 * @property digitsWhile  digits written meanwhile
 */
export interface MistakeDiagnosis extends MoveMistake {
  stayedMs: number | null;
  digitsWhile: number;
}

/** What went wrong with the player's wrong digit, move `i`. An API that doesn't say why leaves that unknown. */
export function diagnoseMistake(moves: readonly YourMove[], i: number): MistakeDiagnosis {
  const { cell, t, mistake } = moves[i];
  let j = i + 1;
  while (j < moves.length && moves[j].cell !== cell) j++;
  const digitsWhile = moves.slice(i + 1, j).filter((m) => m.digit !== EMPTY).length;
  return { ...(mistake ?? { why: 'unknown', clash: null, againstNotes: false }), stayedMs: j < moves.length ? moves[j].t - t : null, digitsWhile };
}

/** "Row 3 already had both its 5s: a slip. You fixed it 0:04 later, before writing another digit." Says nothing of why when that's unknown; can be empty. */
export function mistakeText(size: number, digit: number, d: MistakeDiagnosis): string {
  const rules = rulesFor(size);
  const why = d.clash
    ? `${d.clash.type === 'row' ? 'Row' : d.clash.type === 'column' ? 'Column' : 'Box'} ${d.clash.index + 1} already had ${rules.frequency[digit] > 1 ? `both its ${digit}s` : `its ${digit}`}: a slip.`
    : d.why === 'unknown'
      ? ''
      : d.againstNotes
        ? `Your own notes had ruled a ${digit} out here: a guess, or a misread.`
        : `The digits on the board still allowed a ${digit} here: a guess, or a misread.`;
  if (d.stayedMs === null) return why;
  const stayed =
    d.digitsWhile === 0
      ? `You fixed it ${formatTime(d.stayedMs)} later, before writing another digit.`
      : `It stayed ${formatTime(d.stayedMs)}, through ${d.digitsWhile === 1 ? '1 more digit' : `${d.digitsWhile} more digits`}.`;
  return why ? `${why} ${stayed}` : stayed;
}

/** How many of the slips were a 1 or 5 (π's doubled digits) where the unit already had both: losing count of the two. */
export function doubledSlips(size: number, moves: readonly YourMove[], mistakes: ReadonlyMap<number, Pick<MistakeDiagnosis, 'clash'>>): number {
  const rules = rulesFor(size);
  let count = 0;
  mistakes.forEach((d, i) => {
    if (d.clash && rules.frequency[moves[i].digit] > 1) count++;
  });
  return count;
}
