import { formatTime } from '../game/format';
import type { GameState } from '../game/game';
import { boardAt as logBoardAt, DIGIT, type LogEvent } from '../game/moveLog';
import { EMPTY } from '../game/rules';
import type { PuzzleBreakdown, YourMove } from './api';
import { mistakeText, type MistakeDiagnosis } from './mistakes';
import { hintStepsOf, isRewrite } from './moves';
import { emptyBoard, solutionOf } from './steps';
import type { StuckMoment } from './stuck';
import { cellName, neededPhrase } from './wording';

/** The replay of the player's solve: the board before each move, what Pi says about it, how it went, and the moments worth stopping at. */

/** A supporter's moves from their account, as a log of digits (no notes), for the replay. */
export function movesAsEvents(moves: readonly YourMove[]): LogEvent[] {
  return moves.map((m) => [m.t, m.cell, DIGIT, m.digit]);
}

/**
 * The player's board just before their move `position` (or, at moves.length, once solved): their
 * digits, and their notes when the log is this browser's (`events`, which has them).
 */
export function replayBoard(breakdown: PuzzleBreakdown, moves: readonly YourMove[], events: readonly LogEvent[], position: number): GameState {
  const t = position < moves.length ? moves[position].t : Infinity;
  // Everything before the move's own time, plus moves at that same time that come before it.
  const before = events.filter((e) => e[0] < t);
  const sameTime = moves.slice(0, position).filter((m) => m.t === t);
  // With the solution, wrong digits show red, as they did in the game.
  return { ...emptyBoard(breakdown, solutionOf(breakdown)), ...logBoardAt([...before, ...movesAsEvents(sameTime)], breakdown.givens, t) };
}

/** What Pi says about the move about to be made in the replay, with what the player's notes back up of it (its `check`). */
export function moveCaption(size: number, move: YourMove, mistake: MistakeDiagnosis | null = null, notesMs = 0): string {
  const where = cellName(size, move.cell);
  const after = `after ${formatTime(move.thinkMs)}${notesMs > 0 ? ` (${formatTime(notesMs)} of it filling in notes)` : ''}`;
  if (move.digit === 0) return `You erased ${where}.`;
  const needed = neededPhrase(move.strategy, move.direct);
  if (!move.correct) {
    const about = mistake ? mistakeText(size, move.digit, mistake) : '';
    const why = about ? ` ${about}` : '';
    return `You wrote a ${move.digit} in ${where} ${after}: not this cell's digit.${why}${needed ? ` What the board needed then was ${needed}.` : ''}`;
  }
  const hints = hintStepsOf(move);
  if (hints > 0) {
    return `You wrote a ${move.digit} in ${where} ${after}, with ${hints === 1 ? 'a hint step' : `${hints} hint steps`}.${needed ? ` It needed ${needed}.` : ''}`;
  }
  const guessed =
    move.check?.tried != null
      ? ` You tried a ${move.check.tried} here first, so it may have been a guess.`
      : move.check?.unshown
        ? " Your notes didn't show it yet: a good guess, or worked out in your head."
        : '';
  return `You wrote a ${move.digit} in ${where} ${after}.${needed ? ` It needed ${needed}.` : ''}${guessed}`;
}

/**
 * How a move went, as the replay shows it: the player kept moving, got stuck before it, wrote it
 * after a hint, or it was wrong; or nothing to judge (an erase, a right digit written again).
 */
export type MoveKind = 'smooth' | 'stuck' | 'hint' | 'mistake' | 'erase' | 'again';

export const MOVE_KINDS: Record<MoveKind, { label: string }> = {
  smooth: { label: 'Kept moving' },
  stuck: { label: 'Stuck, then found it' },
  hint: { label: 'After a hint' },
  mistake: { label: 'Wrong digit' },
  erase: { label: 'Erase' },
  again: { label: 'Written again' },
};

/** How move `position` went, given where the player got stuck (`stuckAt`, from `stuckMoments`). */
export function moveKindOf(move: YourMove, position: number, stuckAt: ReadonlySet<number>): MoveKind {
  if (move.digit === EMPTY) return 'erase';
  if (!move.correct) return 'mistake';
  if (isRewrite(move)) return 'again';
  if (hintStepsOf(move) > 0) return 'hint';
  return stuckAt.has(position) ? 'stuck' : 'smooth';
}

/** Something worth stopping at in the replay: a stuck moment, a wrong digit, or a digit after a hint. */
export type MomentKind = 'stuck' | 'mistake' | 'hint';

export interface Moment {
  /** The move it's just before (an index into the moves). */
  position: number;
  kind: MomentKind;
}

const MOMENT_ORDER: readonly MomentKind[] = ['stuck', 'mistake', 'hint'];

/** The moments of a solve in order, one per move (stuck over a wrong digit over a hint). */
export function momentsOf(moves: readonly YourMove[], stuck: readonly Pick<StuckMoment, 'position' | 'unstuck'>[]): Moment[] {
  const at = new Map<number, MomentKind>();
  const mark = (position: number, kind: MomentKind) => {
    const was = at.get(position);
    if (position >= 0 && (was === undefined || MOMENT_ORDER.indexOf(kind) < MOMENT_ORDER.indexOf(was))) at.set(position, kind);
  };
  stuck.forEach((s) => mark(s.position, s.unstuck === 'hint' ? 'hint' : 'stuck'));
  moves.forEach((m, i) => {
    if (!m.correct && m.digit !== EMPTY) mark(i, 'mistake');
  });
  return [...at.entries()].map(([position, kind]) => ({ position, kind })).sort((a, b) => a.position - b.position);
}

/** The next moment after `position` (direction 1) or the last before it (-1); null if there's none. */
export function adjacentMoment(moments: readonly Moment[], position: number, direction: 1 | -1): Moment | null {
  if (direction === 1) return moments.find((m) => m.position > position) ?? null;
  return moments.findLast((m) => m.position < position) ?? null;
}
