import { newGame, type GameState } from '../game/game';
import { cellsOfUnits, whereToLook, type ExplainedMove, type BoardHighlight } from '../game/hints';
import { boxOf, colOf, EMPTY, rowOf, rulesFor, unitIsFullFor, type UnitRef } from '../game/rules';
import { strategyName } from '../game/strategies';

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
 * badges are out of, and the lesson pages seo.ts lists. The same list as practice/lessons.json (a
 * test checks), kept here so only Practice has to load the lessons' boards.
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

const WITH_LESSON: ReadonlySet<string> = new Set(LESSON_TECHNIQUES.map((t) => t.strategy));

/** Whether there's a lesson to send a player to for this technique. */
export function hasLesson(strategy: string): boolean {
  return WITH_LESSON.has(strategy);
}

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

/** The same with its article: "a naked pair", "an X-Wing", "an intersection removal". */
export function withArticle(name: string): string {
  return `${/^([aeiou]|X-)/i.test(name) ? 'an' : 'a'} ${techniqueNoun(name)}`;
}

/**
 * Why `digit` can't go in `cell`: the first of its row, column and box that already has all the
 * copies π allows ("row 3 already has a 4", "box 5 already has both its 5s"), or null if none does.
 */
export function whyNot(size: number, values: readonly number[], cell: number, digit: number): string | null {
  const rules = rulesFor(size);
  const names = [`row ${rowOf(rules, cell) + 1}`, `column ${colOf(rules, cell) + 1}`, `box ${boxOf(rules, cell) + 1}`];
  const full = rules.unitsOf[cell].findIndex((unit) => unitIsFullFor(rules, values, unit, digit));
  if (full < 0) return null;
  return `${names[full]} already has ${rules.frequency[digit] > 1 ? `both its ${digit}s` : `a ${digit}`}`;
}

/**
 * What to tell the player about an answer that wasn't it. A wrong digit says why when the board
 * shows it (`why`, from {@link whyNot}): feedback that explains teaches more than "wrong".
 */
export function verdictMessage(verdict: Exclude<Verdict, 'CORRECT'>, answer: DrillAnswer, techniqueName: string, why: string | null = null): string {
  if (verdict === 'WRONG') {
    if (answer.kind === 'remove') return 'One of those notes is the answer for its cell, so it has to stay. Have another look.';
    return why
      ? `That ${answer.digit} can’t go there: ${why}.`
      : `Nothing rules a ${answer.digit} out there, but nothing makes it the only choice either. Have another look.`;
  }
  return answer.kind === 'place'
    ? `That's the right digit, but it isn't found with ${withArticle(techniqueName)}. Look for one.`
    : `Those notes can come out, but not because of ${withArticle(techniqueName)}. Look for one.`;
}

/** What a placing board's first step asks the player to find. */
const FIND: Record<string, string> = {
  HIDDEN_SINGLE_BOX: 'Find a box where a digit has only one place left.',
  HIDDEN_SINGLE_LINE: 'Find a row or column where a digit has only one place left.',
  NAKED_SINGLE: 'Find a cell that can only take one digit.',
  TWIN_SPLIT: 'Find a row, column or box missing both its 1s or both its 5s, with three places for them.',
};

/**
 * What to do on a board, as numbered steps shown above it: what to find, then what to tap.
 *
 * @param lookIn   the shaded area for a technique that works on notes (null if none)
 * @param notesOn  whether Notes is on right now: the steps say to switch it if it's the wrong way around
 * @param anySingle a combo's second stage: any single the technique left counts, so don't name one
 */
export function boardSteps(strategy: string, lookIn: readonly UnitRef[] | null, notesOn: boolean, anySingle = false): string[] {
  if (placesDigits(strategy)) {
    const find = anySingle ? 'Find a cell down to one note, or a digit with one place left in a row, column or box.' : (FIND[strategy] ?? 'Find the cell.');
    return [find, notesOn ? 'Turn Notes off, then tap that cell and the digit.' : 'Tap that cell, then the digit.'];
  }
  const noun = techniqueNoun(strategyName(strategy) ?? strategy);
  return [
    lookIn ? `${whereToLook(lookIn)} Find the ${noun} in the shaded cells.` : `Find the ${noun}.`,
    `${notesOn ? 'Tap a cell, then a digit' : 'Turn Notes on, then tap a cell and a digit'}, to take that note out. Do it for each note the ${noun} rules out.`,
    'Press Check.',
  ];
}

/** What the board points at for a move: its units, its pattern, and the cell it fills or the cells it clears. */
export function moveHighlight(size: number, move: ExplainedMove): BoardHighlight {
  return {
    area: cellsOfUnits(rulesFor(size), move.units),
    pattern: move.pattern,
    blockers: move.blockers,
    target: move.cell,
    cleared: [...new Set(move.eliminations.map((e) => e.cell))],
  };
}

/** The notes once a move's eliminations are made. */
export function notesAfter(notes: readonly number[], move: ExplainedMove): number[] {
  const after = [...notes];
  for (const { cell, digit } of move.eliminations) after[cell] &= ~(1 << digit);
  return after;
}

/** Hints a practice board has before Show me. Mirrors pidoku-api's PracticeService.HINTS. */
export const PRACTICE_HINTS = 2;

export interface PracticeHint {
  text: string;
  /** What the board shows with the hint: always the area, then more the further in. */
  highlight: BoardHighlight;
}

/**
 * Hint `level` (1 or 2) toward `move`, a step short of giving it away (that's Show me):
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
