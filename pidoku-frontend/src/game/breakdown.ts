import type { BreakdownStep, BreakdownTip, PuzzleBreakdown, SolveLogBody, YourMove, YourSolveBreakdown } from '../api/client';
import type { BoardHighlight } from '../components/Board';
import { formatTime } from './format';
import { newGame, type GameState } from './game';
import { cellsOfUnits } from './hints';
import { boardAt as logBoardAt, DIGIT, placementsOf, RESUMED, type LogEvent, type MoveLog } from './moveLog';
import { placesDigits, techniqueNoun } from './practice';
import { rulesFor } from './rules';
import { strategyInfo, strategyName } from './strategies';

/**
 * A puzzle's breakdown (`GET /api/puzzles/{shareCode}/breakdown`): the route the engine's human
 * solver takes through a puzzle the player has solved. The summary is for everyone who solved it;
 * stepping through it is a thank-you for supporters.
 */

/** The board just before step `index`: the givens with every digit placed by the steps before it. */
export function valuesAt(givens: readonly number[], steps: readonly BreakdownStep[], index: number): number[] {
  const values = [...givens];
  for (let i = 0; i < index && i < steps.length; i++) {
    const { cell, digit } = steps[i];
    if (cell !== null && digit !== null) values[cell] = digit;
  }
  return values;
}

/** The steps to stop at, by index: the key ones, or with `all` every one. */
export function visibleSteps(steps: readonly BreakdownStep[], all: boolean): number[] {
  const indices: number[] = [];
  steps.forEach((step, i) => {
    if (all || step.key) indices.push(i);
  });
  return indices;
}

/** Where to be after switching between key and every step: `index` if it's shown, else the shown step before it (or the first). */
export function nearestVisible(visible: readonly number[], index: number): number {
  let best = visible[0] ?? 0;
  for (const i of visible) {
    if (i > index) break;
    best = i;
  }
  return best;
}

function emptyBoard(breakdown: PuzzleBreakdown): GameState {
  return newGame({
    id: `breakdown:${breakdown.shareCode}`,
    name: 'Breakdown',
    difficulty: null,
    size: breakdown.size,
    givens: breakdown.givens,
    solution: null,
    score: null,
    hardestStrategy: null,
  });
}

/** The board as it was before a step: the puzzle's givens as givens, the solver's digits as written, and the solver's notes when the step needs them. */
export function boardAt(breakdown: PuzzleBreakdown, index: number): GameState {
  const steps = breakdown.steps ?? [];
  const game = emptyBoard(breakdown);
  const notes = steps[index]?.notes;
  return { ...game, values: valuesAt(breakdown.givens, steps, index), notes: notes ? [...notes] : game.notes };
}

/** What the board points at for a step: its units, its pattern, and the cell it fills or the cells it clears. */
export function stepHighlight(size: number, step: BreakdownStep): BoardHighlight {
  return {
    area: cellsOfUnits(rulesFor(size), step.units),
    pattern: step.pattern,
    blockers: step.blockers,
    target: step.cell,
    cleared: [...new Set(step.eliminations.map((e) => e.cell))],
  };
}

/** A technique and how often it came up: "X-Wing ×2", or just "X-Wing" once. */
export function techniqueLabel(strategy: string, count: number): string {
  const name = strategyName(strategy) ?? strategy;
  return count > 1 ? `${name} ×${count}` : name;
}

/**
 * One line on what made the puzzle hard, from the summary alone (no cells, nothing that gives a
 * move away): the techniques past the singles it needed, and its tight spots.
 */
export function summaryLine(breakdown: Pick<PuzzleBreakdown, 'techniques' | 'bottlenecks'>): string {
  // The singles are the Beginner tier; a twin split places digits too, but it isn't one.
  const beyond = breakdown.techniques.filter((t) => t.tier !== 'BEGINNER');
  const needed = beyond.length === 0 ? 'Singles all the way.' : `Beyond singles: ${list(beyond.map((t) => techniqueLabel(t.strategy, t.count)))}.`;
  const tight = breakdown.bottlenecks;
  if (tight === 0) return needed;
  return `${needed} ${tight} tight spot${tight === 1 ? '' : 's'}, where at most two cells could be filled.`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** What's sent of a logged solve: its digits and hint times. Null when there's nothing to send. */
export function logBody(log: Pick<MoveLog, 'events'> | null): SolveLogBody | null {
  if (!log) return null;
  const body = placementsOf(log.events);
  return body.placements.some(([, cell]) => cell !== RESUMED) ? body : null;
}

/** "a naked pair", "an X-Wing", "an intersection removal". */
export function aTechnique(strategy: string): string {
  const noun = techniqueNoun(strategyName(strategy) ?? strategy);
  return `${/^[aeiouAEIOUX]/.test(noun) ? 'an' : 'a'} ${noun}`;
}

/** What a digit needed, as the end of a sentence: "a hidden single", "a naked pair first", "a few singles ahead". */
export function neededPhrase(strategy: string | null, direct: boolean): string | null {
  if (!strategy) return null;
  if (direct) return aTechnique(strategy);
  return placesDigits(strategy) ? 'a few singles ahead' : `${aTechnique(strategy)} first`;
}

/** The result screen's line about the player's own solve: their longest think, and what that digit needed. */
export function teaserLine(think: NonNullable<YourSolveBreakdown['longestThink']>): string {
  const needed = neededPhrase(think.strategy, think.direct);
  return `Longest time spent thinking: ${formatTime(think.thinkMs)}${needed ? `, before a digit that needed ${needed}` : ''}.`;
}

/** The player's longest thinks over correct digits, longest first. */
export function longestThinks(moves: readonly YourMove[], count = 3): YourMove[] {
  return moves
    .filter((m) => m.correct && m.digit !== 0)
    .sort((a, b) => b.thinkMs - a.thinkMs)
    .slice(0, count);
}

export interface TechniqueTime {
  strategy: string;
  /** Correct digits that needed it. */
  count: number;
  /** Time spent before those digits, all together. */
  thinkMs: number;
}

/** Time spent by what each correct digit needed, most time first. Digits whose need is unknown are left out. */
export function thinkByTechnique(moves: readonly YourMove[]): TechniqueTime[] {
  const by = new Map<string, TechniqueTime>();
  for (const m of moves) {
    if (!m.correct || m.strategy === null) continue;
    const entry = by.get(m.strategy) ?? { strategy: m.strategy, count: 0, thinkMs: 0 };
    entry.count++;
    entry.thinkMs += m.thinkMs;
    by.set(m.strategy, entry);
  }
  return [...by.values()].sort((a, b) => b.thinkMs - a.thinkMs);
}

/** The wrong digits. */
export function mistakesOf(moves: readonly YourMove[]): YourMove[] {
  return moves.filter((m) => !m.correct && m.digit !== 0);
}

/** "row 4, column 7" for a cell index. */
export function cellName(size: number, cell: number): string {
  return `row ${Math.floor(cell / size) + 1}, column ${(cell % size) + 1}`;
}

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
  const { values, notes } = logBoardAt([...before, ...movesAsEvents(sameTime)], breakdown.givens, t);
  return { ...emptyBoard(breakdown), values, notes };
}

/** What Pi says about the move about to be made in the replay. */
export function moveCaption(size: number, move: YourMove): string {
  const where = cellName(size, move.cell);
  const after = `after ${formatTime(move.thinkMs)}`;
  if (move.digit === 0) return `You erased ${where}.`;
  const needed = neededPhrase(move.strategy, move.direct);
  if (!move.correct) {
    return `You wrote a ${move.digit} in ${where} ${after}: not this cell's digit.${needed ? ` What the board needed then was ${needed}.` : ''}`;
  }
  return `You wrote a ${move.digit} in ${where} ${after}.${needed ? ` It needed ${needed}.` : ''}`;
}

/**
 * How often the player used each technique: the single that placed each of their digits, and each
 * elimination credited to them. Counted the way the solver's steps are, so the two compare.
 */
export function yourTechniqueCounts(moves: readonly YourMove[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of moves) {
    if (!m.correct) continue;
    for (const strategy of [...(m.placedBy ? [m.placedBy] : []), ...m.found]) counts.set(strategy, (counts.get(strategy) ?? 0) + 1);
  }
  return counts;
}

export interface TechniqueRow {
  strategy: string;
  solver: number;
  you: number;
}

/** The solver's technique counts beside the player's: the solver's in its order (cheapest first), then any only the player used. */
export function compareTechniques(techniques: PuzzleBreakdown['techniques'], moves: readonly YourMove[]): TechniqueRow[] {
  const yours = yourTechniqueCounts(moves);
  const rows = techniques.map((t) => ({ strategy: t.strategy, solver: t.count, you: yours.get(t.strategy) ?? 0 }));
  for (const [strategy, you] of yours) if (!techniques.some((t) => t.strategy === strategy)) rows.push({ strategy, solver: 0, you });
  return rows;
}

/** What a tip says: where the player spent long, what was open then, and what to look out for. */
export function tipText(size: number, tip: BreakdownTip, move: YourMove): { lead: string; move: string; lookFor: string | null } {
  const lead = `You spent ${formatTime(move.thinkMs)} before your ${move.digit} in ${cellName(size, move.cell)}.`;
  const opening = tip.sameCell ? 'It was the easiest move on the board' : tip.easier ? 'An easier move was open' : "The board's easiest move then";
  const info = strategyInfo(tip.step.strategy);
  return { lead, move: `${opening}: ${tip.step.text}`, lookFor: info ? info.lookFor : null };
}
