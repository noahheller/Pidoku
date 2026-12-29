import { formatTime } from '../game/format';
import { EMPTY } from '../game/rules';
import { techniqueRank } from '../game/strategies';
import { placesDigits } from '../practice/practice';
import type { PuzzleBreakdown, YourMove } from './api';
import { solutionOf } from './steps';
import { list } from './wording';

/** The player's own moves: what they came to, where the time went, and how they got past what the puzzle needed. */

/** The hint steps that went into a move: 0 for none (and from an API that doesn't say). */
export function hintStepsOf(m: Pick<YourMove, 'hintSteps'>): number {
  return m.hintSteps ?? 0;
}

/** A right digit written where it already stood (after an undo, say): nothing new to judge. */
export function isRewrite(m: YourMove): boolean {
  return m.correct && m.digit !== EMPTY && m.strategy === null && m.direct;
}

/** How many cells the player filled with their right digit (a digit written again counts once). */
export function digitsPlaced(moves: readonly YourMove[]): number {
  return new Set(moves.filter((m) => m.correct && m.digit !== EMPTY).map((m) => m.cell)).size;
}

/** All the time the log covers: every think, wrong digits, erases and hinted digits included. */
export function totalThinkMs(moves: readonly YourMove[]): number {
  return moves.reduce((sum, m) => sum + m.thinkMs, 0);
}

/**
 * Time that went on putting things right: before wrong digits and erases (`fixingMs`), and before
 * digits that came after a hint (`hintedMs`).
 */
export function timeOnFixes(moves: readonly YourMove[]): { fixingMs: number; hintedMs: number } {
  let fixingMs = 0;
  let hintedMs = 0;
  for (const m of moves) {
    if (m.digit === EMPTY || !m.correct) fixingMs += m.thinkMs;
    else if (hintStepsOf(m) > 0) hintedMs += m.thinkMs;
  }
  return { fixingMs, hintedMs };
}

/** Under this, time isn't worth a mention. */
const NOTICEABLE_MS = 5_000;

/** The summary's line on that time, or null when next to none went on it. */
export function fixesText({ fixingMs, hintedMs }: { fixingMs: number; hintedMs: number }): string | null {
  const parts: string[] = [];
  if (fixingMs >= NOTICEABLE_MS) parts.push(`${formatTime(fixingMs)} on wrong digits and erasing them`);
  if (hintedMs >= NOTICEABLE_MS) parts.push(`${formatTime(hintedMs)} before digits that came with a hint`);
  return parts.length === 0 ? null : `About ${list(parts)}.`;
}

/** How the player got past a technique: on their own, with a hint, by guessing, or their digits didn't need it. */
export type HardStepOutcome = 'own' | 'hint' | 'guess' | 'notNeeded';

/**
 * A technique past the singles, and how the player got past it.
 *
 * @property solver   how often the solver's route needed it (0: only the player's did)
 * @property position the player's digit that decides the outcome (the first after a hint, the
 *                    first guessed, else the first that needed it); null when none needed it
 */
export interface HardStep {
  strategy: string;
  solver: number;
  outcome: HardStepOutcome;
  position: number | null;
}

/**
 * What the puzzle needed past the singles, and how the player got past each: the solver's
 * techniques (cheapest first), then any only the player's route needed. A digit needed a technique
 * when it was its hardest or one of the eliminations credited to it. That's what the board
 * required, not what the player saw: they may have gotten there another way. A digit whose `check` has
 * `tried` went in after a guess in its cell.
 */
export function hardSteps(techniques: PuzzleBreakdown['techniques'], moves: readonly YourMove[]): HardStep[] {
  const digits = moves.flatMap((m, i) => (m.correct && m.digit !== EMPTY && !isRewrite(m) ? [i] : []));
  const step = (strategy: string, solver: number): HardStep => {
    const needing = digits.filter((i) => moves[i].strategy === strategy || moves[i].found.includes(strategy));
    const hinted = needing.find((i) => hintStepsOf(moves[i]) > 0);
    const guessed = needing.find((i) => moves[i].check?.tried != null);
    if (needing.length === 0) return { strategy, solver, outcome: 'notNeeded', position: null };
    if (hinted !== undefined) return { strategy, solver, outcome: 'hint', position: hinted };
    if (guessed !== undefined) return { strategy, solver, outcome: 'guess', position: guessed };
    return { strategy, solver, outcome: 'own', position: needing[0] };
  };
  const rows = techniques.filter((t) => t.tier !== 'BEGINNER').map((t) => step(t.strategy, t.count));
  // A harder route than the solver's: eliminations its route didn't make.
  const theirs = new Set<string>();
  for (const i of digits) {
    for (const strategy of [moves[i].strategy, ...moves[i].found]) {
      if (strategy && !placesDigits(strategy) && !techniques.some((t) => t.strategy === strategy)) theirs.add(strategy);
    }
  }
  return [...rows, ...[...theirs].sort((a, b) => techniqueRank(a) - techniqueRank(b)).map((strategy) => step(strategy, 0))];
}

/** A part of the solve, set by where the solver met its eliminations. */
export interface Phase {
  name: 'opening' | 'middle' | 'finish';
  /** The moves in it: positions `from` up to (not including) `to`. */
  from: number;
  to: number;
  thinkMs: number;
  /** Right digits new to the board. */
  digits: number;
  /** For the middle, the eliminations the solver made in it, cheapest first; else empty. */
  needed: string[];
}

/**
 * The player's solve in three parts, by how full their board was against the solver's: the
 * opening, before the board was as full as the solver's at its first elimination; the middle, up
 * to and including the digit after its last; and the finish. Null when the solver needed no
 * elimination (singles all the way), or without its steps.
 */
export function phasesOf(breakdown: Pick<PuzzleBreakdown, 'givens' | 'steps'>, moves: readonly YourMove[]): Phase[] | null {
  const steps = breakdown.steps;
  if (!steps) return null;
  const first = steps.findIndex((s) => s.cell === null);
  if (first < 0) return null;
  let last = steps.length - 1;
  while (steps[last].cell !== null) last--;
  const placedBefore = (k: number) => steps.slice(0, k).filter((s) => s.cell !== null).length;
  const start = placedBefore(first);
  const end = placedBefore(last);
  const needed = [...new Set(steps.slice(first, last + 1).filter((s) => s.cell === null).map((s) => s.strategy))].sort((a, b) => techniqueRank(a) - techniqueRank(b));

  // How many cells held their right digit just before each move.
  const solution = solutionOf(breakdown);
  const right = new Set<number>();
  const phases: Phase[] = [
    { name: 'opening', from: 0, to: 0, thinkMs: 0, digits: 0, needed: [] },
    { name: 'middle', from: 0, to: 0, thinkMs: 0, digits: 0, needed },
    { name: 'finish', from: 0, to: 0, thinkMs: 0, digits: 0, needed: [] },
  ];
  let phase = 0;
  moves.forEach((m, i) => {
    while (phase < 2 && right.size >= (phase === 0 ? start : end + 1)) {
      phase++;
      phases[phase].from = i;
    }
    const p = phases[phase];
    p.thinkMs += m.thinkMs;
    const correct = solution ? solution[m.cell] === m.digit : m.correct;
    if (correct && m.digit !== EMPTY) {
      if (!right.has(m.cell)) p.digits++;
      right.add(m.cell);
    } else right.delete(m.cell);
  });
  // Each part runs up to the next (a part with no moves is empty).
  for (let k = phase + 1; k < 3; k++) phases[k].from = moves.length;
  for (let k = 0; k < 3; k++) phases[k].to = k < 2 ? phases[k + 1].from : moves.length;
  return phases;
}
