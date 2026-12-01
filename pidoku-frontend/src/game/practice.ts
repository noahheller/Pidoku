import type { ExplainedMove } from '../api/client';
import type { BoardHighlight } from '../components/Board';
import { newGame, type GameState } from './game';
import { cellsOfUnits, whereToLook } from './hints';
import { EMPTY, rulesFor } from './rules';

/**
 * Practice mode: technique lessons and "find the move" drills. A drill board is a moment from a
 * real puzzle's solve; the player finds one move the technique makes, either placing a digit or
 * removing candidates from the notes. A single's board shows only the digits, as in a game: that's
 * how singles are found. The other techniques work on notes, so their boards come with the
 * solver's notes filled in.
 *
 * Lessons are bundled (practice/lessons.json) and graded here; drills come from the API, which
 * grades them. Both grade the same way as the engine's DrillGrader.
 */

/** Drills a player without a supporter badge can start in any 24 hours. Mirrors pidoku-api's PracticeService.FREE_DRILLS. */
export const FREE_DRILLS = 3;

/**
 * The techniques with a lesson, easiest first, with the engine's tier: what a profile's lesson
 * badges are out of. The same list as practice/lessons.json (a test checks), kept here so profiles
 * needn't load the lessons.
 */
export const LESSON_TECHNIQUES: readonly { strategy: string; tier: string }[] = [
  { strategy: 'HIDDEN_SINGLE_BOX', tier: 'BEGINNER' },
  { strategy: 'HIDDEN_SINGLE_LINE', tier: 'BEGINNER' },
  { strategy: 'NAKED_SINGLE', tier: 'BEGINNER' },
  { strategy: 'NAKED_PAIR', tier: 'EASY' },
  { strategy: 'TWIN_SPLIT', tier: 'EASY' },
  { strategy: 'INTERSECTION_REMOVAL', tier: 'EASY' },
  { strategy: 'HIDDEN_PAIR', tier: 'EASY' },
  { strategy: 'NAKED_TRIPLE', tier: 'MEDIUM' },
  { strategy: 'HIDDEN_TRIPLE', tier: 'MEDIUM' },
  { strategy: 'X_WING', tier: 'HARD' },
  { strategy: 'W_WING', tier: 'EXPERT' },
];

/** The techniques whose move places a digit (the singles and the twin split); the rest remove candidates. Mirrors StrategyEnum.placesDigits. */
const PLACING = new Set(['HIDDEN_SINGLE_BOX', 'HIDDEN_SINGLE_LINE', 'NAKED_SINGLE', 'TWIN_SPLIT']);

export function placesDigits(strategy: string): boolean {
  return PLACING.has(strategy);
}

export interface Candidate {
  cell: number;
  digit: number;
}

/** What the player did on a drill board. */
export type DrillAnswer = { kind: 'place'; cell: number; digit: number } | { kind: 'remove'; eliminations: Candidate[] };

/** A move the technique makes on a board, as lessons.json lists them. */
export type DrillMove = { cell: number; digit: number; eliminations?: undefined } | { eliminations: Candidate[]; cell?: undefined };

/** CORRECT: the technique's move. NOT_THIS_TECHNIQUE: true, but found another way. WRONG: not true. */
export type Verdict = 'CORRECT' | 'NOT_THIS_TECHNIQUE' | 'WRONG';

/** A drill board: digits (0 for empty) and each cell's candidates (bit 1 << digit). */
export interface DrillBoardDef {
  size: number;
  board: number[];
  notes: number[];
  /** Known for lessons, so a wrong digit can show in red; drills from the API don't send it. */
  solution: number[] | null;
}

/** The board as the player sees it: a single's without notes (the engine's candidates are still in def). */
export function asShown(def: DrillBoardDef, strategy: string): DrillBoardDef {
  return placesDigits(strategy) ? { ...def, notes: def.notes.map(() => 0) } : def;
}

/**
 * The board as a game: its digits are fixed like givens, and its notes are as shown (see asShown),
 * or all kept with `keepNotes` (a combo's single, which is found on the notes the technique left).
 */
export function drillGame(def: DrillBoardDef, strategy: string, keepNotes = false): GameState {
  const game = newGame({
    id: 'drill',
    name: 'Drill',
    difficulty: null,
    size: def.size,
    givens: def.board,
    solution: def.solution,
    score: null,
    hardestStrategy: null,
  });
  // A single is a digit to write; anything else is candidates to take out of the notes.
  return { ...game, notes: [...(keepNotes ? def : asShown(def, strategy)).notes], notesMode: !placesDigits(strategy) };
}

/**
 * The player's answer so far, comparing the board with how it started: a digit written into an
 * empty cell, else the candidates taken out of the notes. Notes added back count for nothing.
 * Null when they haven't done anything yet.
 */
export function answerOf(start: DrillBoardDef, values: readonly number[], notes: readonly number[]): DrillAnswer | null {
  for (let i = 0; i < start.board.length; i++) {
    if (start.board[i] === EMPTY && values[i] !== EMPTY) return { kind: 'place', cell: i, digit: values[i] };
  }
  const eliminations: Candidate[] = [];
  for (let i = 0; i < start.board.length; i++) {
    if (start.board[i] !== EMPTY) continue;
    const removed = start.notes[i] & ~notes[i];
    for (let d = 1; d < 32; d++) if (removed & (1 << d)) eliminations.push({ cell: i, digit: d });
  }
  return eliminations.length > 0 ? { kind: 'remove', eliminations } : null;
}

/**
 * Grades an answer as the engine's DrillGrader does, for lessons (bundled with every move the
 * technique makes). A placement is correct when it's one of those moves; a removal when every
 * candidate removed belongs to a single one of them, so finding part of a pair's eliminations is
 * enough.
 */
export function gradeLocally(moves: readonly DrillMove[], solution: readonly number[], answer: DrillAnswer): Verdict {
  if (answer.kind === 'place') {
    if (moves.some((m) => m.cell === answer.cell && m.digit === answer.digit)) return 'CORRECT';
    return solution[answer.cell] === answer.digit ? 'NOT_THIS_TECHNIQUE' : 'WRONG';
  }
  if (answer.eliminations.some((c) => solution[c.cell] === c.digit)) return 'WRONG';
  const inOneMove = moves.some(
    (m) => m.eliminations !== undefined && answer.eliminations.every((c) => m.eliminations.some((e) => e.cell === c.cell && e.digit === c.digit)),
  );
  return inOneMove ? 'CORRECT' : 'NOT_THIS_TECHNIQUE';
}

/** A technique's name inside a sentence: "naked pair", but "X-Wing" keeps its capitals. */
export function techniqueNoun(name: string): string {
  return /^[A-Z]-/.test(name) ? name : name.toLowerCase();
}

/** What to tell the player about an answer that wasn't it. */
export function verdictMessage(verdict: Exclude<Verdict, 'CORRECT'>, answer: DrillAnswer, techniqueName: string): string {
  if (verdict === 'WRONG') {
    return answer.kind === 'place'
      ? `That ${answer.digit} doesn't go there. Have another look.`
      : 'One of those candidates is the answer for its cell, so it can’t come out. Have another look.';
  }
  return answer.kind === 'place'
    ? `That's the right digit, but it isn't found with ${article(techniqueName)} ${techniqueNoun(techniqueName)}. Look for one.`
    : `Those candidates can come out, but not because of ${article(techniqueName)} ${techniqueNoun(techniqueName)}. Look for one.`;
}

/** "an" before "X-Wing" and "intersection", "a" otherwise. */
function article(name: string): string {
  return /^([aeiou]|X-)/i.test(name) ? 'an' : 'a';
}

/** Hints a practice board has before Show me. Mirrors pidoku-api's PracticeService.HINTS. */
export const PRACTICE_HINTS = 2;

export interface PracticeHint {
  text: string;
  /** What the board shows with the hint: always the area, then more the further in. */
  highlight: BoardHighlight;
}

/**
 * Hint `level` (1 or 2) towards `move`, a step short of giving it away (that's Show me):
 * - Hidden singles: 1 the row, column or box; 2 the digit, with the filled cells that rule it out.
 * - Naked single: 1 the cell's box; 2 the cell itself.
 * - Twin split: 1 the row, column or box that needs both copies; 2 the digit, the unit that links
 *   two of its spots and the copy already in it, leaving the player to work out the third spot.
 * - Everything else (the area is already shaded): 1 the pattern's cells; 2 the cells that lose
 *   candidates, leaving the player to work out which digit.
 */
export function practiceHint(strategy: string, move: ExplainedMove, level: number, size: number): PracticeHint {
  const rules = rulesFor(size);
  const area = cellsOfUnits(rules, move.units);
  const plain = { pattern: [], blockers: [], target: null };
  if (strategy === 'NAKED_SINGLE') {
    // The cell's row, column and box together give the cell away, so only its box at first.
    const box = move.units.filter((u) => u.type === 'box');
    if (level === 1) return { text: whereToLook(box), highlight: { area: cellsOfUnits(rules, box), ...plain } };
    return {
      text: 'This cell has only one digit left. Check its row, column and box.',
      highlight: { area, pattern: move.cell === null ? [] : [move.cell], blockers: [], target: null },
    };
  }
  if (strategy === 'TWIN_SPLIT') {
    // units: the one needing both copies, then the ones linking two of its spots.
    const [main, ...links] = move.units;
    if (level === 1) return { text: whereToLook([main]), highlight: { area: cellsOfUnits(rules, [main]), ...plain } };
    const d = move.digit;
    const link = links.length === 1 ? `the same ${links[0].type}` : 'a row, column or box';
    return {
      text: `This ${main.type} still needs both its ${d}s. Two of its spots for a ${d} are in ${link} as a circled ${d}, so only one of them can take it. Where does the other go?`,
      highlight: { area, pattern: [], blockers: move.blockers, target: null },
    };
  }
  if (placesDigits(strategy)) {
    if (level === 1) return { text: whereToLook(move.units), highlight: { area, ...plain } };
    const d = move.digit;
    const why = move.blockers.length === 0 ? '' : move.blockers.length === 1 ? ` The circled ${d} rules out the other cells.` : ` The circled ${d}s rule out the other cells.`;
    return { text: `Where can a ${d} go?${why}`, highlight: { area, pattern: [], blockers: move.blockers, target: null } };
  }
  if (level === 1) return { text: 'The pattern is in the yellow cells.', highlight: { area, pattern: move.pattern, blockers: [], target: null } };
  return {
    text: 'Candidates come out of the dashed cells. Which digit?',
    highlight: { area, pattern: move.pattern, blockers: [], target: null, cleared: [...new Set(move.eliminations.map((e) => e.cell))] },
  };
}

/** "2 of 3 free drills left", "No free drills left", or null for a supporter (unlimited). */
export function drillsLeftText(drillsLeft: number | null, freeDrills: number): string | null {
  if (drillsLeft === null) return null;
  if (drillsLeft === 0) return 'No free drills left for now';
  return `${drillsLeft} of ${freeDrills} free drill${freeDrills === 1 ? '' : 's'} left`;
}

/** When the next free drill comes, as the player reads it: "at 4:05 PM", or "tomorrow at 9:30 AM". */
export function nextDrillText(nextDrillAt: string, now: Date = new Date()): string {
  const at = new Date(nextDrillAt);
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return at.toDateString() === now.toDateString() ? `at ${time}` : `tomorrow at ${time}`;
}
