import type { BreakdownStep, BreakdownTip, CompareBody, MoveMistake, PuzzleBreakdown, SolveLogBody, StuckMomentDto, StuckSummary, YourMove, YourSolveBreakdown } from '../api/client';
import { formatTime } from '../game/format';
import { newGame, type GameState } from '../game/game';
import { cellsOfUnits, type BoardHighlight } from '../game/hints';
import { boardAt as logBoardAt, DIGIT, NOTES, placementsOf, RESUMED, SYNC_NOTES, type LogEvent, type MoveLog } from '../game/moveLog';
import { EMPTY, rulesFor } from '../game/rules';
import { strategyInfo, strategyName, techniqueRank } from '../game/strategies';
import { placesDigits, techniqueNoun, type DrillBoardDef, type DrillMove } from '../practice/practice';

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
 * not kept). Notes go only when the log has them all: an empty list says the player took none, and
 * leaving them out that we can't tell. Null when there's nothing to send.
 */
export function logBody(log: Pick<MoveLog, 'events'> & Partial<Pick<MoveLog, 'notesTruncated'>> | null, withNotes = false): SolveLogBody | null {
  if (!log) return null;
  const body = placementsOf(log.events);
  if (!body.placements.some(([, cell]) => cell !== RESUMED)) return null;
  if (!withNotes || log.notesTruncated !== false) return body;
  return { ...body, notes: notesOf(log.events) };
}

/**
 * What the breakdown is sent: the log (if any), and what the player's account may not have yet of
 * the moves they weren't stuck before (`add`) and those they took back (`back`). Null with none of them.
 */
export function compareBody(log: SolveLogBody | null, word: { add: readonly number[]; back: readonly number[] } | null): CompareBody | null {
  if (!word || word.add.length + word.back.length === 0) return log;
  return { ...log, ...(word.add.length > 0 && { notStuck: [...word.add] }), ...(word.back.length > 0 && { takenBack: [...word.back] }) };
}

/** Every change to the notes, `[t, cell, mask]`, on the clock the digits are sent on (never backward). */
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

/**
 * The result screen's line about where the player got stuck (`yours.stuck`, for anyone): how often,
 * how many times the singles had run out, and the longest.
 */
export function stuckTeaser({ count, eliminations, longest }: Pick<StuckSummary, 'count' | 'eliminations' | 'longest'>): string {
  if (count === 0 || !longest) return 'You never got stuck: no long thinks, hints or guesses.';
  const ranOut = 'where the singles had run out and the board needed an elimination';
  const which = eliminations === 0 ? '' : count === 1 ? `, ${ranOut}` : `, ${eliminations === count ? 'all of them' : `${eliminations} of them`} ${ranOut}`;
  const how = longest.unstuck === 'hint' ? ', until a hint' : longest.unstuck === 'guess' ? ', ending in a wrong digit' : '';
  const way = longest.wayOn ? `; the way on was ${aTechnique(longest.wayOn)}` : '';
  return `Stuck ${count === 1 ? 'once' : `${count} times`}${which}. ${count === 1 ? 'It was' : 'The longest was'} ${formatTime(longest.thinkMs)}${how}${way}.`;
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

/** Whether the log has the player taking any notes (auto notes count). */
export function tookNotes(events: readonly LogEvent[]): boolean {
  return events.some(([, , kind, value]) => (kind === NOTES || kind === SYNC_NOTES) && value !== 0);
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

/** What a wrong digit the board allowed was: all we can see of it. */
const NOT_ITS_DIGIT = 'not its digit, though the board still allowed it (a guess, or a misread)';

/** What a stuck moment's board to try is, and what to find there, without giving the way on away. */
export function tryText(tip: Pick<BreakdownTip, 'step'>, move: YourMove): string {
  const board = hintStepsOf(move) > 0 ? 'Your board from before the hint' : move.correct ? `Your board just before that ${move.digit}` : `Your board just before that ${move.digit} went in`;
  const notes = tip.step.notes ? ', with the candidates as they could have been' : '';
  const find = placesDigits(tip.step.strategy) ? 'a digit a single places' : aTechnique(tip.step.strategy);
  return `${board}${notes}. ${hintStepsOf(move) > 0 ? "Now it's your turn: find" : 'Find'} ${find}.`;
}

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

/** How move `position` went, given where the player got stuck (`stuckAt`, from {@link stuckMoments}). */
export function moveKindOf(move: YourMove, position: number, stuckAt: ReadonlySet<number>): MoveKind {
  if (move.digit === EMPTY) return 'erase';
  if (!move.correct) return 'mistake';
  if (isRewrite(move)) return 'again';
  if (hintStepsOf(move) > 0) return 'hint';
  return stuckAt.has(position) ? 'stuck' : 'smooth';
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

/** How many of the slips were a 1 or 5 (π's doubled digits) where the unit already had both: losing count of the two. */
export function doubledSlips(size: number, moves: readonly YourMove[], mistakes: ReadonlyMap<number, Pick<MistakeDiagnosis, 'clash'>>): number {
  const rules = rulesFor(size);
  let count = 0;
  mistakes.forEach((d, i) => {
    if (d.clash && rules.frequency[moves[i].digit] > 1) count++;
  });
  return count;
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
