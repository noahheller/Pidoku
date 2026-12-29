import { formatTime } from '../game/format';
import type { BreakdownTip, StuckMomentDto, StuckSummary, YourMove, YourSolveBreakdown } from './api';
import { hintStepsOf } from './moves';
import { aTechnique, cellName, neededPhrase, NOT_ITS_DIGIT } from './wording';

/** Where the player got stuck, as the server judged it, and a way on from there. */

/** How the player got going again: found the way on, took a hint, or guessed. */
export type Unstuck = 'found' | 'hint' | 'guess';

/**
 * A place the player got stuck.
 *
 * @property position    the move it came before: their digit, or for a guess the wrong digit
 * @property stuckMs     the think before that move
 * @property tip         the server's tip from there, when there is one:
 *                       at the longest moments, but for one whose move a longer one already has
 * @property elimination the singles had run out: the board needed an elimination
 * @property digits      digits found together in a quick run, the first at `position`
 */
export interface StuckMoment {
  position: number;
  stuckMs: number;
  unstuck: Unstuck;
  tip: BreakdownTip | null;
  elimination: boolean;
  digits: number;
}

/**
 * Every place the player got stuck, longest first, as the server judged them
 * (`yours.stuck.moments`; none when it doesn't send them), each with its tip.
 */
export function stuckMoments(moves: readonly YourMove[], tips: readonly BreakdownTip[], judged: readonly StuckMomentDto[] | null): StuckMoment[] {
  const tipAt = (i: number) => tips.find((t) => t.move === i) ?? null;
  return (judged ?? [])
    .filter((s) => s.move >= 0 && s.move < moves.length)
    .map((s) => ({ position: s.move, stuckMs: s.thinkMs, unstuck: s.unstuck, tip: tipAt(s.move), elimination: s.elimination, digits: s.digits ?? 1 }));
}

/** "Stuck 2:00 before your 4 in row 1, column 3, then you found it." */
export function stuckLead(size: number, stuck: Pick<StuckMoment, 'stuckMs' | 'unstuck'> & Partial<Pick<StuckMoment, 'digits'>>, move: YourMove): string {
  const time = formatTime(stuck.stuckMs);
  const where = cellName(size, move.cell);
  const more = (stuck.digits ?? 1) - 1;
  switch (stuck.unstuck) {
    case 'found':
      return `Stuck ${time} before your ${move.digit} in ${where}, then you found it${more > 0 ? ` and ${more === 1 ? '1 more digit' : `${more} more digits`}` : ''}.`;
    case 'hint': {
      const steps = hintStepsOf(move);
      return `Stuck ${time} before your ${move.digit} in ${where}: ${steps === 1 ? 'a hint step' : `${steps} hint steps`} got you going.`;
    }
    case 'guess':
      return `Stuck ${time} before a ${move.digit} in ${where}: ${NOT_ITS_DIGIT}.`;
  }
}

/**
 * Where the player got stuck (`yours.stuck`), in a line: how often, how many times the singles had run
 * out, and the longest.
 */
export function stuckTeaser({ count, eliminations, longest }: Pick<StuckSummary, 'count' | 'eliminations' | 'longest'>): string {
  if (count === 0 || !longest) return 'You never got stuck: no long thinks, hints or guesses.';
  const ranOut = 'where the singles had run out and the board needed an elimination';
  const which = eliminations === 0 ? '' : count === 1 ? `, ${ranOut}` : `, ${eliminations === count ? 'all of them' : `${eliminations} of them`} ${ranOut}`;
  const how = longest.unstuck === 'hint' ? ', until a hint' : longest.unstuck === 'guess' ? ', ending in a wrong digit' : '';
  const way = longest.wayOn ? `; the way on was ${aTechnique(longest.wayOn)}` : '';
  return `Stuck ${count === 1 ? 'once' : `${count} times`}${which}. ${count === 1 ? 'It was' : 'The longest was'} ${formatTime(longest.thinkMs)}${how}${way}.`;
}

/** The line about the player's own solve, for anyone: where they got stuck or, from an older API, their longest think. Null with neither. */
export function yourSolveLine(yours: Pick<YourSolveBreakdown, 'stuck' | 'longestThink'> | null): string | null {
  if (yours?.stuck) return stuckTeaser(yours.stuck);
  return yours?.longestThink ? teaserLine(yours.longestThink) : null;
}

/** The player's longest think, and what that digit needed. */
export function teaserLine(think: NonNullable<YourSolveBreakdown['longestThink']>): string {
  const needed = neededPhrase(think.strategy, think.direct);
  return `Longest time spent thinking: ${formatTime(think.thinkMs)}${needed ? `, before a digit that needed ${needed}` : ''}.`;
}

/**
 * One way on from the board just before a move (its `before`), for a stuck moment with no tip of
 * its own: "A way on then was a naked pair." Null without that context.
 */
export function wayOnText(size: number, move: YourMove): string | null {
  const before = move.before;
  if (!before?.easiest) return null;
  const technique = aTechnique(before.easiest);
  if (before.cell === move.cell && before.digit === move.digit) return `A way on then was this very digit: ${technique}.`;
  // The same cell with another digit: the move was a wrong digit.
  const there = before.cell != null && before.digit != null ? `: a ${before.digit} in ${before.cell === move.cell ? 'that same cell' : cellName(size, before.cell)}` : '';
  return `A way on then was ${technique}${there}.`;
}

/** The cell a way on fills, when it's another than the move's: to point at. Null otherwise. */
export function wayOnCell(move: YourMove): number | null {
  const before = move.before;
  if (!before || before.cell == null || before.cell === move.cell) return null;
  return before.cell;
}
