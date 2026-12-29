import { formatTime } from '../game/format';
import { strategyInfo } from '../game/strategies';
import { placesDigits, type DrillBoardDef, type DrillMove } from '../practice/practice';
import type { BreakdownTip, PuzzleBreakdown, YourMove, YourSolveBreakdown } from './api';
import { hintStepsOf } from './moves';
import { solutionOf } from './steps';
import { aTechnique, cellName, NOT_ITS_DIGIT } from './wording';

/** The server's tips: what to look for where the player was stuck longest, and that board to try for themselves. */

/**
 * The server's tips, longest stuck moment first, whichever way each ended. Those from a hint or a
 * wrong digit come apart (`otherTips`), so that a page from before them doesn't take them for
 * digits the player found.
 */
export function tipsOf(yours: Pick<YourSolveBreakdown, 'tips' | 'otherTips' | 'stuck'>): BreakdownTip[] {
  const order = (yours.stuck?.moments ?? []).map((s) => s.move);
  return [...(yours.tips ?? []), ...(yours.otherTips ?? [])].sort((a, b) => order.indexOf(a.move) - order.indexOf(b.move));
}

/**
 * What a tip says: where the player spent long, what was open then, and what to look out for. The
 * think can have ended in a digit of their own, one that came with a hint, or a wrong one.
 */
export function tipText(size: number, tip: BreakdownTip, move: YourMove): { lead: string; move: string; lookFor: string | null } {
  const spent = `You spent ${formatTime(move.thinkMs)} before`;
  const where = `${move.digit} in ${cellName(size, move.cell)}`;
  const hints = hintStepsOf(move);
  const lead = !move.correct
    ? `${spent} a ${where}: ${NOT_ITS_DIGIT}.`
    : hints > 0
      ? `${spent} your ${where}, and ${hints === 1 ? 'a hint step' : `${hints} hint steps`} got you going.`
      : `${spent} your ${where}.`;
  // Never "an easier move was open": that judges the order the player looks in, not what they can do.
  // Nor "the easiest move on the board" of a digit it took a hint to find.
  const there = !move.correct && tip.step.cell === move.cell ? ' in that same cell' : '';
  const opening = tip.skipped
    ? `With what your notes already showed, ${tip.sameCell ? 'it was the next move' : `a way on was${there}`}`
    : !tip.sameCell
      ? `A way on then${there && ` was${there}`}`
      : hints > 0
        ? 'A way on then was this very digit'
        : 'It was the easiest move on the board';
  const info = strategyInfo(tip.step.strategy);
  return { lead, move: `${opening}: ${tip.step.text}`, lookFor: info ? info.lookFor : null };
}

/** What a stuck moment's board to try is, and what to find there, without giving the way on away. */
export function tryText(tip: Pick<BreakdownTip, 'step'>, move: YourMove): string {
  const board = hintStepsOf(move) > 0 ? 'Your board from before the hint' : move.correct ? `Your board just before that ${move.digit}` : `Your board just before that ${move.digit} went in`;
  const notes = tip.step.notes ? ', with the candidates as they could have been' : '';
  const find = placesDigits(tip.step.strategy) ? 'a digit a single places' : aTechnique(tip.step.strategy);
  return `${board}${notes}. ${hintStepsOf(move) > 0 ? "Now it's your turn: find" : 'Find'} ${find}.`;
}

/**
 * A tip as a board to try: the position it came from, with the candidates it needs, and every
 * move that counts as finding it, for {@link gradeLocally}. Null from an API that doesn't send them.
 *
 * @property keepNotes a single found on the candidates (with eliminations made before it), so the notes stay up
 */
export function tipDrill(breakdown: Pick<PuzzleBreakdown, 'size' | 'givens' | 'steps'>, tip: BreakdownTip): { def: DrillBoardDef; moves: DrillMove[]; keepNotes: boolean } | null {
  if (!tip.board || !tip.answers || tip.answers.length === 0) return null;
  const moves: DrillMove[] = tip.answers.map((a) => (a.cell !== null && a.digit !== null ? { cell: a.cell, digit: a.digit } : { eliminations: a.eliminations ?? [] }));
  const notes = tip.step.notes ? [...tip.step.notes] : tip.board.map(() => 0);
  return {
    def: { size: breakdown.size, board: [...tip.board], notes, solution: solutionOf(breakdown) },
    moves,
    keepNotes: placesDigits(tip.step.strategy) && tip.step.notes !== null,
  };
}
