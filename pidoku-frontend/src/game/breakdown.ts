import type { BreakdownStep, BreakdownTip, PuzzleBreakdown, SolveLogBody, YourMove, YourSolveBreakdown } from '../api/client';
import type { BoardHighlight } from '../components/Board';
import { formatTime } from './format';
import { newGame, type GameState } from './game';
import { cellsOfUnits } from './hints';
import { boardAt as logBoardAt, DIGIT, NOTES, placementsOf, RESUMED, SYNC_NOTES, type LogEvent, type MoveLog } from './moveLog';
import { placesDigits, techniqueNoun, type DrillBoardDef, type DrillMove } from './practice';
import { candidateMask, EMPTY, rulesFor, unitIsFullFor, type Rules } from './rules';
import { strategyInfo, strategyName, techniqueRank } from './strategies';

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

function emptyBoard(breakdown: PuzzleBreakdown, solution: number[] | null = null): GameState {
  return newGame({
    id: `breakdown:${breakdown.shareCode}`,
    name: 'Breakdown',
    difficulty: null,
    size: breakdown.size,
    givens: breakdown.givens,
    solution,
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

/** The solution, from the solver's steps (a supporter's), or null without them or if they don't fill the board. */
export function solutionOf(breakdown: Pick<PuzzleBreakdown, 'givens' | 'steps'>): number[] | null {
  if (!breakdown.steps) return null;
  const values = valuesAt(breakdown.givens, breakdown.steps, breakdown.steps.length);
  return values.includes(EMPTY) ? null : values;
}

/** The solver's step that placed `digit` in `cell`, or null if none did (a given, or no steps). */
export function solverStepFor(steps: readonly BreakdownStep[] | null, cell: number, digit: number): number | null {
  const i = steps ? steps.findIndex((s) => s.cell === cell && s.digit === digit) : -1;
  return i < 0 ? null : i;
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

/**
 * What's sent of a logged solve: its digits and hint times, and with `withNotes` its notes too, so
 * the breakdown judges each digit on the board the player had (they're used for that answer and
 * not kept). Notes go only when the log has them all. Null when there's nothing to send.
 */
export function logBody(log: Pick<MoveLog, 'events'> & Partial<Pick<MoveLog, 'notesTruncated'>> | null, withNotes = false): SolveLogBody | null {
  if (!log) return null;
  const body = placementsOf(log.events);
  if (!body.placements.some(([, cell]) => cell !== RESUMED)) return null;
  if (!withNotes || log.notesTruncated !== false) return body;
  const notes = notesOf(log.events);
  return notes.length > 0 ? { ...body, notes } : body;
}

/** Every change to the notes, `[t, cell, mask]`, on the clock the digits are sent on (never backwards). */
function notesOf(events: readonly LogEvent[]): [number, number, number][] {
  const notes: [number, number, number][] = [];
  let latest = 0;
  for (const [at, cell, kind, value] of events) {
    latest = Math.max(latest, at);
    if (kind === NOTES || kind === SYNC_NOTES) notes.push([latest, cell, value]);
  }
  return notes;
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

/** The hint steps that went into a move: 0 for none (and from an API that doesn't say). */
export function hintStepsOf(m: Pick<YourMove, 'hintSteps'>): number {
  return m.hintSteps ?? 0;
}

/** A right digit written where it already stood (after an undo, say): nothing new to judge. */
export function isRewrite(m: YourMove): boolean {
  return m.correct && m.digit !== EMPTY && m.strategy === null && m.direct;
}

/** A right digit new to the board that the player found on their own: no hint went into it. */
export function isOwnDigit(m: YourMove): boolean {
  return m.correct && m.digit !== EMPTY && !isRewrite(m) && hintStepsOf(m) === 0;
}

/** How many cells the player filled with their right digit (a digit written again counts once). */
export function digitsPlaced(moves: readonly YourMove[]): number {
  return new Set(moves.filter((m) => m.correct && m.digit !== EMPTY).map((m) => m.cell)).size;
}

/** All the time the log covers: every think, wrong digits, erases and hinted digits included. */
export function totalThinkMs(moves: readonly YourMove[]): number {
  return moves.reduce((sum, m) => sum + m.thinkMs, 0);
}

/** The player's longest thinks over digits of their own (no hint, not written again), longest first. */
export function longestThinks(moves: readonly YourMove[], count = 3): YourMove[] {
  return moves
    .filter(isOwnDigit)
    .sort((a, b) => b.thinkMs - a.thinkMs)
    .slice(0, count);
}

/** The hardest technique any of the player's own digits needed, or null if none needed a known one. */
export function hardestNeeded(moves: readonly YourMove[]): string | null {
  let hardest: string | null = null;
  for (const m of moves) {
    if (!isOwnDigit(m) || m.strategy === null) continue;
    if (hardest === null || techniqueRank(m.strategy) > techniqueRank(hardest)) hardest = m.strategy;
  }
  return hardest;
}

/** The share (0 to 1) of the player's own digits a single placed straight away; null with none. */
export function directShare(moves: readonly YourMove[]): number | null {
  const own = moves.filter(isOwnDigit);
  return own.length === 0 ? null : own.filter((m) => m.direct).length / own.length;
}

export interface TechniqueTime {
  strategy: string;
  /** Correct digits that needed it. */
  count: number;
  /** Time spent before those digits, all together. */
  thinkMs: number;
}

/** Moves and the time spent before them. */
export interface TimeBucket {
  count: number;
  thinkMs: number;
}

/**
 * Where the player's time went: before each of their own digits, under what it needed (most time
 * first), and the rest in buckets, so it all adds up to {@link totalThinkMs}.
 *
 * @property hinted  right digits that came after hint steps
 * @property fixing  wrong digits, erases, and right digits written again
 * @property unknown their own digits the solver didn't get to in time
 */
export interface TimeSplit {
  techniques: TechniqueTime[];
  hinted: TimeBucket;
  fixing: TimeBucket;
  unknown: TimeBucket;
}

export function thinkByTechnique(moves: readonly YourMove[]): TimeSplit {
  const by = new Map<string, TechniqueTime>();
  const hinted = { count: 0, thinkMs: 0 };
  const fixing = { count: 0, thinkMs: 0 };
  const unknown = { count: 0, thinkMs: 0 };
  const add = (bucket: TimeBucket, m: YourMove) => {
    bucket.count++;
    bucket.thinkMs += m.thinkMs;
  };
  for (const m of moves) {
    if (!m.correct || m.digit === EMPTY || isRewrite(m)) add(fixing, m);
    else if (hintStepsOf(m) > 0) add(hinted, m);
    else if (m.strategy === null) add(unknown, m);
    else {
      const entry = by.get(m.strategy) ?? { strategy: m.strategy, count: 0, thinkMs: 0 };
      add(entry, m);
      by.set(m.strategy, entry);
    }
  }
  return { techniques: [...by.values()].sort((a, b) => b.thinkMs - a.thinkMs), hinted, fixing, unknown };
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
  // With the solution, wrong digits show red, as they did in the game.
  return { ...emptyBoard(breakdown, solutionOf(breakdown)), ...playerBoardBefore(breakdown.givens, moves, events, position) };
}

/** The player's digits and notes just before their move `position` (or, at moves.length, once solved). */
function playerBoardBefore(givens: readonly number[], moves: readonly YourMove[], events: readonly LogEvent[], position: number): { values: number[]; notes: number[] } {
  const t = position < moves.length ? moves[position].t : Infinity;
  // Everything before the move's own time, plus moves at that same time that come before it.
  const before = events.filter((e) => e[0] < t);
  const sameTime = moves.slice(0, position).filter((m) => m.t === t);
  return logBoardAt([...before, ...movesAsEvents(sameTime)], givens, t);
}

/**
 * What Pi says about the move about to be made in the replay, with what the player's notes back up
 * of it (`check`, see {@link checkNotes}).
 */
export function moveCaption(size: number, move: YourMove, check: Pick<NotesCheck, 'unshown' | 'tried'> | null = null, mistake: MistakeDiagnosis | null = null): string {
  const where = cellName(size, move.cell);
  const after = `after ${formatTime(move.thinkMs)}`;
  if (move.digit === 0) return `You erased ${where}.`;
  const needed = neededPhrase(move.strategy, move.direct);
  if (!move.correct) {
    const why = mistake ? ` ${mistakeText(size, move.digit, mistake)}` : '';
    return `You wrote a ${move.digit} in ${where} ${after}: not this cell's digit.${why}${needed ? ` What the board needed then was ${needed}.` : ''}`;
  }
  const hints = hintStepsOf(move);
  if (hints > 0) {
    return `You wrote a ${move.digit} in ${where} ${after}, with ${hints === 1 ? 'a hint step' : `${hints} hint steps`}.${needed ? ` It needed ${needed}.` : ''}`;
  }
  const guessed =
    check?.tried != null
      ? ` You tried a ${check.tried} here first, so this looks like a guess.`
      : check?.unshown
        ? " Your notes didn't show it yet: a good guess, or worked out in your head."
        : '';
  return `You wrote a ${move.digit} in ${where} ${after}.${needed ? ` It needed ${needed}.` : ''}${guessed}`;
}

/**
 * What the player's notes back up of one of their moves (see {@link checkNotes}).
 *
 * @property credited the eliminations credited to the player at this move: their notes showed them by now
 * @property unshown  for a digit that needed an elimination first, that technique when their notes
 *                    didn't show it yet: they guessed, or worked it out in their head. Null otherwise
 * @property tried    for an `unshown` digit, the wrong digit the player wrote in the same cell just
 *                    before (one the digits on the board still allowed, so not a slip): a guess,
 *                    then. Null otherwise
 */
export interface NotesCheck {
  credited: string[];
  unshown: string | null;
  tried: number | null;
}

/**
 * Which of the eliminations the solver credits to the player's digits (each digit's `found`) their
 * notes back up. A digit and a lucky guess look the same, so an elimination is the player's only
 * once their notes leave out what it removed; until then it's carried on and checked again at each
 * later digit. A digit that went in before its hardest elimination was in the notes is `unshown`.
 *
 * @param events this browser's log of the solve, with its notes; null when there are none to go by
 *               (a log from the account, or one whose notes stopped being logged), so no elimination is shown
 */
export function checkNotes(breakdown: Pick<PuzzleBreakdown, 'size' | 'givens'>, moves: readonly YourMove[], events: readonly LogEvent[] | null): NotesCheck[] {
  const rules = rulesFor(breakdown.size);
  let pending: { strategy: string; removed: readonly { cell: number; digit: number }[] }[] = [];
  return moves.map((m, i) => {
    if (!m.correct || m.digit === EMPTY) return { credited: [], unshown: null, tried: null };
    // A hint's eliminations are the hint's, not the player's to be checked.
    const own = hintStepsOf(m) > 0 ? [] : m.found.map((strategy, k) => ({ strategy, removed: m.removed[k] ?? [] }));
    if (pending.length === 0 && own.length === 0) return { credited: [], unshown: null, tried: null };
    const board = events ? playerBoardBefore(breakdown.givens, moves, events, i) : null;
    const credited: string[] = [];
    const unshownOwn = new Set<string>();
    const still: typeof pending = [];
    for (const [step, isOwn] of [...pending.map((s) => [s, false] as const), ...own.map((s) => [s, true] as const)]) {
      if (board && notesShow(rules, board, step.removed)) credited.push(step.strategy);
      else {
        still.push(step);
        if (isOwn) unshownOwn.add(step.strategy);
      }
    }
    pending = still;
    const unshown = m.strategy !== null && unshownOwn.has(m.strategy) ? m.strategy : null;
    return { credited, unshown, tried: unshown ? triedFirst(rules, breakdown.givens, moves, i) : null };
  });
}

/**
 * The wrong digit the player wrote in move `i`'s cell last before it, if the digits on the board
 * then still allowed it (a digit they ruled out is a slip, not a guess). Null otherwise.
 */
function triedFirst(rules: Rules, givens: readonly number[], moves: readonly YourMove[], i: number): number | null {
  const cell = moves[i].cell;
  let j = i - 1;
  while (j >= 0 && (moves[j].cell !== cell || moves[j].digit === EMPTY)) j--;
  if (j < 0 || moves[j].correct) return null;
  const values = [...givens];
  for (const m of moves.slice(0, j)) values[m.cell] = m.digit;
  return clashOf(rules, values, cell, moves[j].digit) === null ? moves[j].digit : null;
}

/** A unit: what a row, column or box is called, and its index from 0. */
export interface UnitName {
  type: 'row' | 'column' | 'box';
  index: number;
}

/** The first of the cell's row, column and box that already holds every copy of `digit` it allows (the cell itself left out); null if none does. */
function clashOf(rules: Rules, values: readonly number[], cell: number, digit: number): UnitName | null {
  const others = [...values];
  others[cell] = EMPTY;
  for (const unit of rules.unitsOf[cell]) {
    if (!unitIsFullFor(rules, others, unit, digit)) continue;
    const i = rules.units.indexOf(unit);
    return { type: i < rules.size ? 'row' : i < 2 * rules.size ? 'column' : 'box', index: i % rules.size };
  }
  return null;
}

/**
 * Why a wrong digit went in, and how long it stayed.
 *
 * @property clash        where the board already held all the digit's copies: a slip. Null for a guess
 * @property againstNotes for a guess, the player's own notes in the cell had ruled the digit out
 * @property stayedMs     until it was erased or written over; null if the log doesn't have that
 * @property digitsWhile  digits written meanwhile
 */
export interface MistakeDiagnosis {
  clash: UnitName | null;
  againstNotes: boolean;
  stayedMs: number | null;
  digitsWhile: number;
}

/**
 * What went wrong with the player's wrong digit, move `i`, on the board as they had it (their
 * digits, wrong ones too, and their notes when `withNotes`).
 */
export function diagnoseMistake(breakdown: Pick<PuzzleBreakdown, 'size' | 'givens'>, moves: readonly YourMove[], events: readonly LogEvent[], i: number, withNotes: boolean): MistakeDiagnosis {
  const rules = rulesFor(breakdown.size);
  const { cell, digit, t } = moves[i];
  const board = playerBoardBefore(breakdown.givens, moves, events, i);
  const clash = clashOf(rules, board.values, cell, digit);
  const notes = board.notes[cell];
  const againstNotes = clash === null && withNotes && board.values[cell] === EMPTY && notes !== 0 && (notes & (1 << digit)) === 0;
  let j = i + 1;
  while (j < moves.length && moves[j].cell !== cell) j++;
  const digitsWhile = moves.slice(i + 1, j).filter((m) => m.digit !== EMPTY).length;
  return { clash, againstNotes, stayedMs: j < moves.length ? moves[j].t - t : null, digitsWhile };
}

/** "Row 3 already had both its 5s: a slip. You fixed it 0:04 later, before writing another digit." */
export function mistakeText(size: number, digit: number, d: MistakeDiagnosis): string {
  const rules = rulesFor(size);
  const why = d.clash
    ? `${d.clash.type === 'row' ? 'Row' : d.clash.type === 'column' ? 'Column' : 'Box'} ${d.clash.index + 1} already had ${rules.frequency[digit] > 1 ? `both its ${digit}s` : `its ${digit}`}: a slip.`
    : d.againstNotes
      ? `A guess, against your own notes: they had ruled a ${digit} out here.`
      : `A guess: the digits on the board still allowed a ${digit} here.`;
  if (d.stayedMs === null) return why;
  const stayed =
    d.digitsWhile === 0
      ? `You fixed it ${formatTime(d.stayedMs)} later, before writing another digit.`
      : `It stayed ${formatTime(d.stayedMs)}, through ${d.digitsWhile === 1 ? '1 more digit' : `${d.digitsWhile} more digits`}.`;
  return `${why} ${stayed}`;
}

/** Whether the log has the player taking any notes (auto notes count). */
export function tookNotes(events: readonly LogEvent[]): boolean {
  return events.some(([, , kind, value]) => (kind === NOTES || kind === SYNC_NOTES) && value !== 0);
}

/**
 * The player's notes show an elimination: in each cell it clears that they had notes in, the digit
 * is left out though their digits alone still allow it, and there's at least one such cell.
 */
function notesShow(rules: Rules, board: { values: readonly number[]; notes: readonly number[] }, removed: readonly { cell: number; digit: number }[]): boolean {
  let seen = 0;
  for (const { cell, digit } of removed) {
    if (board.values[cell] !== EMPTY || board.notes[cell] === 0) continue;
    // Ruled out by a digit since: the notes would leave it out anyway.
    if ((candidateMask(rules, board.values, cell) & (1 << digit)) === 0) continue;
    if ((board.notes[cell] & (1 << digit)) !== 0) return false;
    seen++;
  }
  return seen > 0;
}

/**
 * How often the player used each technique: the single that placed each of their digits, and each
 * elimination their notes showed (`checks`, from {@link checkNotes}). Counted the way the solver's
 * steps are, so the two compare. A digit whose elimination their notes didn't show yet counts nothing.
 */
export function yourTechniqueCounts(moves: readonly YourMove[], checks: readonly NotesCheck[]): Map<string, number> {
  const counts = new Map<string, number>();
  moves.forEach((m, i) => {
    if (!m.correct) return;
    const check = checks[i];
    const placedBy = m.placedBy && !check?.unshown && hintStepsOf(m) === 0 ? [m.placedBy] : [];
    for (const strategy of [...placedBy, ...(check?.credited ?? [])]) counts.set(strategy, (counts.get(strategy) ?? 0) + 1);
  });
  return counts;
}

/**
 * A technique's row in the comparison.
 *
 * @property you   times the player's notes show they used it (or a single placed their digit)
 * @property maybe times their digits needed it but their notes don't show it: done in their head,
 *                 or skipped with a guess
 * @property hinted times it went into a digit after hint steps: the hint's, not theirs.
 *                 `you + maybe + hinted` is what the solver's route credits them with
 */
export interface TechniqueRow {
  strategy: string;
  solver: number;
  you: number;
  maybe: number;
  hinted: number;
}

/**
 * The solver's technique counts beside the player's: the solver's in its order (cheapest first),
 * then any only the player used. The player's are split by what their notes show (`checks`).
 */
export function compareTechniques(techniques: PuzzleBreakdown['techniques'], moves: readonly YourMove[], checks: readonly NotesCheck[]): TechniqueRow[] {
  const shown = yourTechniqueCounts(moves, checks);
  // Everything the solver's route credits their own digits with, shown or not.
  const credited = yourTechniqueCounts(moves, moves.map((m) => ({ credited: hintStepsOf(m) > 0 ? [] : m.found, unshown: null, tried: null })));
  // And what went into digits after a hint.
  const hinted = new Map<string, number>();
  for (const m of moves) {
    if (!m.correct || hintStepsOf(m) === 0) continue;
    for (const strategy of [...(m.placedBy ? [m.placedBy] : []), ...m.found]) hinted.set(strategy, (hinted.get(strategy) ?? 0) + 1);
  }
  const row = (strategy: string, solver: number): TechniqueRow => {
    const you = shown.get(strategy) ?? 0;
    return { strategy, solver, you, maybe: Math.max(0, (credited.get(strategy) ?? 0) - you), hinted: hinted.get(strategy) ?? 0 };
  };
  const rows = techniques.map((t) => row(t.strategy, t.count));
  for (const strategy of new Set([...credited.keys(), ...hinted.keys()])) if (!techniques.some((t) => t.strategy === strategy)) rows.push(row(strategy, 0));
  return rows;
}

/** A tip as shown: the first of its moves the player's notes don't already show. */
export interface ShownTip extends BreakdownTip {
  /** How many of the tip's moves their notes already showed (0: the tip's own move is shown). */
  skipped: number;
}

/**
 * The tips as the player's notes have them. The server tips the easiest move on the board, but it
 * doesn't see the notes: when they already show that move's eliminations (the player had found
 * it), the tip is the first of the solver's next moves (`then`) they don't show. Two thinks that
 * come to the same move are one tip.
 *
 * @param events this browser's log of the solve, with its notes; null when there are none to go by
 */
export function tipsForNotes(breakdown: Pick<PuzzleBreakdown, 'size' | 'givens'>, tips: readonly BreakdownTip[], moves: readonly YourMove[], events: readonly LogEvent[] | null): ShownTip[] {
  const rules = rulesFor(breakdown.size);
  const shown: ShownTip[] = [];
  for (const tip of tips) {
    const options = [tip, ...(tip.then ?? [])];
    let k = 0;
    if (events) {
      const board = playerBoardBefore(breakdown.givens, moves, events, tip.move);
      while (k < options.length - 1 && options[k].step.cell === null && notesShow(rules, board, options[k].step.eliminations)) k++;
    }
    const pick: ShownTip = { ...options[k], move: tip.move, then: [], skipped: k };
    if (shown.some((other) => sameStep(other.step, pick.step))) continue;
    shown.push(pick);
  }
  return shown;
}

function sameStep(a: BreakdownStep, b: BreakdownStep): boolean {
  return a.strategy === b.strategy && a.cell === b.cell && a.digit === b.digit && JSON.stringify(a.eliminations) === JSON.stringify(b.eliminations);
}

/** What a tip says: where the player spent long, what was open then, and what to look out for. */
export function tipText(size: number, tip: BreakdownTip & { skipped?: number }, move: YourMove): { lead: string; move: string; lookFor: string | null } {
  const lead = `You spent ${formatTime(move.thinkMs)} before your ${move.digit} in ${cellName(size, move.cell)}.`;
  const opening = tip.skipped
    ? `With what your notes already showed, ${tip.sameCell ? 'it was the next move' : tip.easier ? 'an easier move was still open' : 'the next move was'}`
    : tip.sameCell
      ? 'It was the easiest move on the board'
      : tip.easier
        ? 'An easier move was open'
        : "The board's easiest move then";
  const info = strategyInfo(tip.step.strategy);
  return { lead, move: `${opening}: ${tip.step.text}`, lookFor: info ? info.lookFor : null };
}

/** Something worth stopping at in the replay: a tip, a wrong digit, a hinted digit or a long think. */
export type MomentKind = 'tip' | 'mistake' | 'hint' | 'think';

export interface Moment {
  /** The move it's just before (an index into the moves). */
  position: number;
  kind: MomentKind;
}

const MOMENT_ORDER: readonly MomentKind[] = ['tip', 'mistake', 'hint', 'think'];

/** The moments of a solve in order, one per move (a tip over a mistake over a hint over a long think). */
export function momentsOf(moves: readonly YourMove[], tips: readonly Pick<BreakdownTip, 'move'>[], thinks: readonly YourMove[]): Moment[] {
  const at = new Map<number, MomentKind>();
  const mark = (position: number, kind: MomentKind) => {
    const was = at.get(position);
    if (position >= 0 && (was === undefined || MOMENT_ORDER.indexOf(kind) < MOMENT_ORDER.indexOf(was))) at.set(position, kind);
  };
  tips.forEach((t) => mark(t.move, 'tip'));
  moves.forEach((m, i) => {
    if (!m.correct && m.digit !== EMPTY) mark(i, 'mistake');
    else if (m.correct && hintStepsOf(m) > 0) mark(i, 'hint');
  });
  thinks.forEach((m) => mark(moves.indexOf(m), 'think'));
  return [...at.entries()].map(([position, kind]) => ({ position, kind })).sort((a, b) => a.position - b.position);
}

/** The next moment after `position` (direction 1) or the last before it (-1); null if there's none. */
export function adjacentMoment(moments: readonly Moment[], position: number, direction: 1 | -1): Moment | null {
  if (direction === 1) return moments.find((m) => m.position > position) ?? null;
  return moments.findLast((m) => m.position < position) ?? null;
}

/** One of the player's longest thinks, with the tip from it when there is one. */
export interface LongThink {
  position: number;
  tip: ShownTip | null;
}

/**
 * Where the player spent longest: every tip's think and their `count` longest thinks, longest
 * first, at most `max`. Tips come from the longest thinks, so the two are mostly the same moves.
 */
export function longThinkItems(moves: readonly YourMove[], tips: readonly ShownTip[], count = 3, max = 4): LongThink[] {
  const positions = new Set([...tips.map((t) => t.move), ...longestThinks(moves, count).map((m) => moves.indexOf(m))]);
  return [...positions]
    .sort((a, b) => moves[b].thinkMs - moves[a].thinkMs)
    .slice(0, max)
    .map((position) => ({ position, tip: tips.find((t) => t.move === position) ?? null }));
}

/**
 * How one of the player's moves went, judged on the board they had (their digits, their notes when
 * the browser sent them, and the eliminations credited by then):
 *
 * - `easiest`: the cheapest single open, the move the solver would have made
 * - `single`: a single, while an easier one was open elsewhere
 * - `found`: no single was open, and they found what the board needed
 * - `ahead`: a digit that needed singles first, while singles were open: worked out ahead
 * - `longWay`: a digit that needed an elimination while singles were still open
 * - `guessed`: right, but after trying a wrong digit in the cell
 * - `hinted`: right, after hint steps
 * - `slip`, `wrongGuess`: a wrong digit the board already ruled out, or one it still allowed
 * - `erase`, `again` (a right digit written again), `unknown` (not worked out in time)
 */
export type MoveVerdict = 'easiest' | 'single' | 'found' | 'ahead' | 'longWay' | 'guessed' | 'hinted' | 'slip' | 'wrongGuess' | 'erase' | 'again' | 'unknown';

/** How the verdicts are drawn: good, fine, a detour, wrong, or nothing to judge. */
export type VerdictGroup = 'good' | 'fine' | 'detour' | 'wrong' | 'other';

export const VERDICTS: Record<MoveVerdict, { label: string; group: VerdictGroup }> = {
  easiest: { label: 'Easiest move', group: 'good' },
  found: { label: 'Found the way on', group: 'good' },
  single: { label: 'A single, not the easiest', group: 'fine' },
  ahead: { label: 'Worked ahead', group: 'fine' },
  longWay: { label: 'Long way round', group: 'detour' },
  guessed: { label: 'Right after a wrong try', group: 'detour' },
  hinted: { label: 'After a hint', group: 'detour' },
  slip: { label: 'Slip', group: 'wrong' },
  wrongGuess: { label: 'Wrong guess', group: 'wrong' },
  erase: { label: 'Erase', group: 'other' },
  again: { label: 'Written again', group: 'other' },
  unknown: { label: 'Not worked out', group: 'other' },
};

/** The verdict on a move, with what its notes check (`check`) and, for a wrong digit, its diagnosis found. */
export function verdictOf(move: YourMove, check: Pick<NotesCheck, 'tried'> | null = null, mistake: Pick<MistakeDiagnosis, 'clash'> | null = null): MoveVerdict {
  if (move.digit === EMPTY) return 'erase';
  if (!move.correct) return mistake?.clash ? 'slip' : 'wrongGuess';
  if (isRewrite(move)) return 'again';
  if (hintStepsOf(move) > 0) return 'hinted';
  if (check?.tried != null) return 'guessed';
  const before = move.before;
  if (!before || move.strategy === null) return 'unknown';
  if (move.direct) return move.cheapest ? 'easiest' : 'single';
  if (before.options === 0) return 'found';
  return placesDigits(move.strategy) ? 'ahead' : 'longWay';
}

/** What Pi adds about a verdict in the replay: what was easier, when something was. Null when there's nothing to add. */
export function verdictText(size: number, move: YourMove, verdict: MoveVerdict): string | null {
  const before = move.before;
  const easiest = before?.easiest ? aTechnique(before.easiest) : null;
  const there = before?.cell != null && before.digit != null ? `a ${before.digit} in ${cellName(size, before.cell)}` : null;
  switch (verdict) {
    case 'easiest':
      return 'That was the easiest move on the board.';
    case 'single':
      return easiest && there ? `Easier still was ${easiest}: ${there}.` : null;
    case 'found':
      return `No single was open here: the board needed ${easiest ?? 'an elimination'} first, and you got there.`;
    case 'ahead':
      return `It needed a few singles first, worked out in your head.${there && easiest ? ` The easiest move then was ${easiest}: ${there}.` : ''}`;
    case 'longWay':
      return `${before && before.options > 1 ? `${before.options} cells` : 'A cell'} could still take a single then${there ? `, ${there} the easiest` : ''}.`;
    default:
      return null;
  }
}

/** The cell of the easiest move just before a move, when it was another cell or digit: to point at. Null otherwise. */
export function easierCell(move: YourMove, verdict: MoveVerdict): number | null {
  if (verdict !== 'single' && verdict !== 'ahead' && verdict !== 'longWay') return null;
  const before = move.before;
  if (!before || before.cell === null || (before.cell === move.cell && before.digit === move.digit)) return null;
  return before.cell;
}

/** The median of some times, or 0 with none. */
function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Time that went on detours, roughly:
 *
 * @property usualMs     the player's usual think before the easiest move (the median), the yardstick
 * @property detourMs    beyond that usual think, before digits taken while an easier move was open
 *                       (a single that wasn't the easiest, or a digit the long way round)
 * @property detours     how many such digits took longer than usual
 * @property fixingMs    before wrong digits and erases
 * @property hintedMs    before digits that came after hint steps
 */
export interface TimeLost {
  usualMs: number;
  detourMs: number;
  detours: number;
  fixingMs: number;
  hintedMs: number;
}

export function timeLost(moves: readonly YourMove[], verdicts: readonly MoveVerdict[]): TimeLost {
  const easiest = moves.filter((_, i) => verdicts[i] === 'easiest').map((m) => m.thinkMs);
  const own = moves.filter((m) => isOwnDigit(m)).map((m) => m.thinkMs);
  const usualMs = median(easiest.length > 0 ? easiest : own);
  let detourMs = 0;
  let detours = 0;
  let fixingMs = 0;
  let hintedMs = 0;
  moves.forEach((m, i) => {
    const v = verdicts[i];
    if (v === 'single' || v === 'longWay') {
      const over = m.thinkMs - usualMs;
      if (over > 0) {
        detourMs += over;
        detours++;
      }
    } else if (v === 'slip' || v === 'wrongGuess' || v === 'erase') fixingMs += m.thinkMs;
    else if (v === 'hinted') hintedMs += m.thinkMs;
  });
  return { usualMs, detourMs, detours, fixingMs, hintedMs };
}

/** Under this, time lost isn't worth a mention. */
const NOTICEABLE_MS = 5_000;

/** The headline's line on time lost, or null when next to none was. */
export function timeLostText(lost: TimeLost): string | null {
  const parts: string[] = [];
  if (lost.detourMs >= NOTICEABLE_MS) parts.push(`${formatTime(lost.detourMs)} on longer looks while an easier move was open`);
  if (lost.fixingMs >= NOTICEABLE_MS) parts.push(`${formatTime(lost.fixingMs)} on wrong digits and erasing them`);
  if (lost.hintedMs >= NOTICEABLE_MS) parts.push(`${formatTime(lost.hintedMs)} before digits that came with a hint`);
  if (parts.length === 0) return null;
  return `About ${list(parts)}.`;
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
