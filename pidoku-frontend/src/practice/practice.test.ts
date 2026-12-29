import { describe, expect, it } from 'vitest';
import practiceServiceSource from '../../../pidoku-api/src/main/java/dev/noahheller/pidoku/pidokuapi/practice/PracticeService.java?raw';
import { gameReducer } from '../game/game';
import type { ExplainedMove } from '../game/hints';
import lessonsFile from './lessons.json';
import {
  answerOf,
  asShown,
  boardSteps,
  drillGame,
  LESSON_TECHNIQUES,
  drillsLeftText,
  FREE_DRILLS,
  gradeLocally,
  hasLesson,
  moveHighlight,
  nextDrillText,
  placesDigits,
  PRACTICE_HINTS,
  practiceHint,
  techniqueNoun,
  verdictMessage,
  whyNot,
  type DrillAnswer,
  type DrillBoardDef,
  type DrillMove,
} from './practice';

interface LessonBoard extends DrillBoardDef {
  moves: DrillMove[];
}

const lessons = lessonsFile.lessons.map((l) => ({
  strategy: l.strategy,
  boards: [l.example, ...l.practice].map((b): LessonBoard => ({ size: lessonsFile.size, board: b.board, notes: b.notes, solution: b.solution, moves: b.moves as DrillMove[] })),
}));

describe('the limits mirror the API', () => {
  it('matches PracticeService', () => {
    expect(practiceServiceSource).toContain(`int FREE_DRILLS = ${FREE_DRILLS};`);
    expect(practiceServiceSource).toContain(`int HINTS = ${PRACTICE_HINTS};`);
  });
});

describe('answerOf', () => {
  const board = lessons.find((l) => l.strategy === 'NAKED_PAIR')!.boards[0];

  it('is nothing until the player does something', () => {
    expect(answerOf(board, board.board, board.notes)).toBeNull();
  });

  it('is a written digit, ahead of any notes taken out', () => {
    const cell = board.board.indexOf(0);
    const values = [...board.board];
    values[cell] = 4;
    const notes = [...board.notes];
    notes[cell + 1] = 0;
    expect(answerOf(board, values, notes)).toEqual({ kind: 'place', cell, digit: 4 });
  });

  it('lists the candidates taken out of the notes, ignoring ones added', () => {
    const cell = board.board.indexOf(0);
    const digit = [1, 2, 3, 4, 5, 6, 9].find((d) => board.notes[cell] & (1 << d))!;
    const other = board.board.indexOf(0, cell + 1);
    const notes = [...board.notes];
    notes[cell] &= ~(1 << digit);
    notes[other] |= 1 << 9;
    expect(answerOf(board, board.board, notes)).toEqual({ kind: 'remove', eliminations: [{ cell, digit }] });
  });
});

describe('gradeLocally', () => {
  it('accepts every move the lessons list, and part of an elimination', () => {
    for (const { boards } of lessons) {
      for (const b of boards) {
        expect(b.moves.length).toBeGreaterThan(0);
        for (const m of b.moves) {
          if (m.eliminations === undefined) {
            expect(gradeLocally(b.moves, b.solution!, { kind: 'place', cell: m.cell, digit: m.digit })).toBe('CORRECT');
          } else {
            expect(gradeLocally(b.moves, b.solution!, { kind: 'remove', eliminations: m.eliminations })).toBe('CORRECT');
            expect(gradeLocally(b.moves, b.solution!, { kind: 'remove', eliminations: [m.eliminations[0]] })).toBe('CORRECT');
          }
        }
      }
    }
  });

  it("calls removing a cell's answer wrong", () => {
    const b = lessons.find((l) => l.strategy === 'X_WING')!.boards[0];
    const cell = b.board.indexOf(0);
    expect(gradeLocally(b.moves, b.solution!, { kind: 'remove', eliminations: [{ cell, digit: b.solution![cell] }] })).toBe('WRONG');
  });

  it('tells the right digit by another technique from a wrong one', () => {
    // An elimination board has no single on it, so no placement is the technique's.
    const b = lessons.find((l) => l.strategy === 'HIDDEN_PAIR')!.boards[1];
    const cell = b.board.indexOf(0);
    const right = b.solution![cell];
    expect(gradeLocally(b.moves, b.solution!, { kind: 'place', cell, digit: right })).toBe('NOT_THIS_TECHNIQUE');
    expect(gradeLocally(b.moves, b.solution!, { kind: 'place', cell, digit: right === 9 ? 6 : 9 })).toBe('WRONG');
  });

  it('calls true eliminations from no single move of the technique not this technique', () => {
    const b = lessons.find((l) => l.strategy === 'NAKED_PAIR')!.boards[0];
    // A candidate that isn't the cell's answer but that no naked pair on the board takes out.
    const listed = new Set(b.moves.flatMap((m) => m.eliminations ?? []).map((c) => `${c.cell}:${c.digit}`));
    let found: { cell: number; digit: number } | null = null;
    for (let cell = 0; cell < b.board.length && !found; cell++) {
      for (const digit of [1, 2, 3, 4, 5, 6, 9]) {
        if (b.notes[cell] & (1 << digit) && digit !== b.solution![cell] && !listed.has(`${cell}:${digit}`)) {
          found = { cell, digit };
          break;
        }
      }
    }
    expect(found).not.toBeNull();
    expect(gradeLocally(b.moves, b.solution!, { kind: 'remove', eliminations: [found!] })).toBe('NOT_THIS_TECHNIQUE');
  });
});

describe('drillGame', () => {
  it('fixes the digits, fills in the notes, and starts in notes mode for eliminations', () => {
    const def = lessons.find((l) => l.strategy === 'NAKED_PAIR')!.boards[0];
    const game = drillGame(def, 'NAKED_PAIR');
    expect(game.notes).toEqual(def.notes);
    expect(game.notesMode).toBe(true);
    expect(drillGame(def, 'HIDDEN_SINGLE_BOX').notesMode).toBe(false);

    // A tap in notes mode takes a candidate out.
    const cell = def.board.indexOf(0);
    const digit = [1, 2, 3, 4, 5, 6, 9].find((d) => def.notes[cell] & (1 << d))!;
    let state = gameReducer(game, { type: 'select', index: cell });
    state = gameReducer(state, { type: 'input', digit });
    expect(answerOf(def, state.values, state.notes)).toEqual({ kind: 'remove', eliminations: [{ cell, digit }] });

    // A filled cell can't be changed.
    const filled = def.board.findIndex((v) => v !== 0);
    state = gameReducer(gameReducer(game, { type: 'select', index: filled }), { type: 'input', digit: 1, asNote: false });
    expect(state.values[filled]).toBe(def.board[filled]);
  });
});

describe('moveHighlight', () => {
  it('shades the units and rings the cells an elimination clears, once each', () => {
    const highlight = moveHighlight(9, {
      strategy: 'X_WING',
      units: [{ type: 'row', index: 0 }],
      pattern: [0, 1],
      blockers: [],
      cell: null,
      digit: null,
      eliminations: [{ cell: 9, digit: 4 }, { cell: 9, digit: 6 }, { cell: 10, digit: 4 }],
      text: '',
    });
    expect(highlight.area).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(highlight.target).toBeNull();
    expect(highlight.cleared).toEqual([9, 10]);
  });
});

describe('hasLesson', () => {
  it('knows which techniques have a lesson to send a player to', () => {
    expect(hasLesson('X_WING')).toBe(true);
    expect(hasLesson('NAKED_QUAD')).toBe(false);
  });
});

describe('asShown', () => {
  it("shows a single's board with no notes, as in a game, and the rest with the solver's", () => {
    const single = lessons.find((l) => l.strategy === 'HIDDEN_SINGLE_BOX')!.boards[0];
    // The engine's candidates are still there; they just aren't shown.
    expect(single.notes.some((n) => n !== 0)).toBe(true);
    expect(asShown(single, 'HIDDEN_SINGLE_BOX').notes.every((n) => n === 0)).toBe(true);
    expect(drillGame(single, 'HIDDEN_SINGLE_BOX').notes.every((n) => n === 0)).toBe(true);

    const pair = lessons.find((l) => l.strategy === 'NAKED_PAIR')!.boards[0];
    expect(asShown(pair, 'NAKED_PAIR')).toBe(pair);
  });
});

describe('practiceHint', () => {
  const lesson = (strategy: string) => lessonsFile.lessons.find((l) => l.strategy === strategy)!;
  const step = (strategy: string) => lesson(strategy).practice[0].step as unknown as ExplainedMove;

  it('points a hidden single at its box, then at the digit and what rules it out', () => {
    const move = step('HIDDEN_SINGLE_BOX');
    const one = practiceHint('HIDDEN_SINGLE_BOX', move, 1, 9);
    expect(one.text).toMatch(/^Look at box \d\.$/);
    expect(one.highlight.area).toHaveLength(9);
    expect(one.highlight.blockers).toEqual([]);
    const two = practiceHint('HIDDEN_SINGLE_BOX', move, 2, 9);
    expect(two.text).toContain(`Where can a ${move.digit} go?`);
    expect(two.highlight.blockers).toEqual(move.blockers);
    // Never the cell itself: that's Show me.
    expect(two.highlight.target).toBeNull();
    expect(two.highlight.pattern).toEqual([]);
  });

  it("points a naked single at its box only, then at the cell", () => {
    const move = step('NAKED_SINGLE');
    const one = practiceHint('NAKED_SINGLE', move, 1, 9);
    expect(one.text).toMatch(/^Look at box \d\.$/);
    expect(one.highlight.area).toHaveLength(9);
    expect(practiceHint('NAKED_SINGLE', move, 2, 9).highlight.pattern).toEqual([move.cell]);
  });

  it('points a twin split at the unit needing both copies, then at what links two of its spots', () => {
    const move = step('TWIN_SPLIT');
    const one = practiceHint('TWIN_SPLIT', move, 1, 9);
    expect(one.text).toMatch(/^Look at (row|column|box) \d\.$/);
    expect(one.highlight.area).toHaveLength(9);
    expect(one.highlight.blockers).toEqual([]);
    const two = practiceHint('TWIN_SPLIT', move, 2, 9);
    expect(two.text).toContain(`still needs both its ${move.digit}s`);
    expect(two.highlight.blockers).toEqual(move.blockers);
    expect(two.highlight.area.length).toBeGreaterThan(9);
    // Never the cell itself: that's Show me.
    expect(two.highlight.target).toBeNull();
    expect(two.highlight.pattern).toEqual([]);
  });

  it('shows a pattern, then where candidates come out, but never which digit', () => {
    const move = step('X_WING');
    const one = practiceHint('X_WING', move, 1, 9);
    expect(one.highlight.pattern).toEqual(move.pattern);
    expect(one.highlight.cleared ?? []).toEqual([]);
    const two = practiceHint('X_WING', move, 2, 9);
    expect(two.highlight.cleared).toEqual([...new Set(move.eliminations.map((e) => e.cell))]);
    expect(two.text).not.toMatch(/\d/);
  });
});

describe('LESSON_TECHNIQUES', () => {
  it('lists the lessons, in order, with their tiers', () => {
    expect(LESSON_TECHNIQUES).toEqual(lessonsFile.lessons.map((l) => ({ strategy: l.strategy, tier: l.tier })));
  });
});

describe('techniques', () => {
  it('knows which techniques place digits', () => {
    expect(placesDigits('NAKED_SINGLE')).toBe(true);
    expect(placesDigits('W_WING')).toBe(false);
    for (const l of lessons) {
      const placing = l.boards[0].moves.every((m) => m.eliminations === undefined);
      expect(placesDigits(l.strategy)).toBe(placing);
    }
  });
});

describe('drill counts', () => {
  it('says how many free drills are left', () => {
    expect(drillsLeftText(2, FREE_DRILLS)).toBe(`2 of ${FREE_DRILLS} free drills left`);
    expect(drillsLeftText(0, FREE_DRILLS)).toBe('No free drills left for now');
    expect(drillsLeftText(null, FREE_DRILLS)).toBeNull();
  });

  it('says when the next one comes', () => {
    const now = new Date(2026, 10, 27, 10, 0);
    expect(nextDrillText(new Date(2026, 10, 27, 16, 5).toISOString(), now)).toMatch(/^at /);
    expect(nextDrillText(new Date(2026, 10, 28, 9, 30).toISOString(), now)).toMatch(/^tomorrow at /);
  });
});

describe('wording', () => {
  it('lowercases technique names in a sentence, except the wings', () => {
    expect(techniqueNoun('Naked pair')).toBe('naked pair');
    expect(techniqueNoun('X-Wing')).toBe('X-Wing');
  });

  it('says what was wrong with an answer', () => {
    const place: DrillAnswer = { kind: 'place', cell: 0, digit: 4 };
    const remove: DrillAnswer = { kind: 'remove', eliminations: [{ cell: 0, digit: 4 }] };
    expect(verdictMessage('WRONG', place, 'X-Wing')).toContain('Nothing rules a 4 out there');
    expect(verdictMessage('WRONG', place, 'X-Wing', 'row 3 already has a 4')).toBe('That 4 can’t go there: row 3 already has a 4.');
    expect(verdictMessage('WRONG', remove, 'X-Wing')).toContain('is the answer for its cell');
    expect(verdictMessage('NOT_THIS_TECHNIQUE', place, 'X-Wing')).toContain('found with an X-Wing');
    expect(verdictMessage('NOT_THIS_TECHNIQUE', remove, 'Naked pair')).toContain('because of a naked pair');
    expect(verdictMessage('NOT_THIS_TECHNIQUE', remove, 'Intersection')).toContain('because of an intersection');
  });
});

describe('boardSteps', () => {
  it('asks a single to find the cell, then tap it and the digit', () => {
    expect(boardSteps('HIDDEN_SINGLE_BOX', null, false)).toEqual(['Find a box where a digit has only one place left.', 'Tap that cell, then the digit.']);
    expect(boardSteps('NAKED_SINGLE', null, true)[1]).toBe('Turn Notes off, then tap that cell and the digit.');
  });

  it("doesn't name the single after a combo's technique, since any one counts", () => {
    expect(boardSteps('HIDDEN_SINGLE_LINE', null, false, true)[0]).toBe('Find a cell down to one note, or a digit with one place left in a row, column or box.');
  });

  it('walks an elimination through where to look, taking notes out, and Check', () => {
    expect(boardSteps('NAKED_PAIR', [{ type: 'row', index: 2 }], true)).toEqual([
      'Look at row 3. Find the naked pair in the shaded cells.',
      'Tap a cell, then a digit, to take that note out. Do it for each note the naked pair rules out.',
      'Press Check.',
    ]);
    expect(boardSteps('X_WING', null, false)[0]).toBe('Find the X-Wing.');
    expect(boardSteps('X_WING', null, false)[1]).toMatch(/^Turn Notes on, then tap a cell and a digit, to take that note out\./);
  });
});

describe('whyNot', () => {
  const board = new Array<number>(81).fill(0);

  it('names the row, column or box that already has the digit', () => {
    const values = [...board];
    values[5] = 4; // row 1
    expect(whyNot(9, values, 0, 4)).toBe('row 1 already has a 4');
    values[5] = 0;
    values[27] = 4; // column 1
    expect(whyNot(9, values, 0, 4)).toBe('column 1 already has a 4');
    values[27] = 0;
    values[20] = 4; // box 1
    expect(whyNot(9, values, 0, 4)).toBe('box 1 already has a 4');
  });

  it('only blocks a 1 or 5 once both are in', () => {
    const values = [...board];
    values[3] = 5;
    expect(whyNot(9, values, 0, 5)).toBeNull();
    values[7] = 5;
    expect(whyNot(9, values, 0, 5)).toBe('row 1 already has both its 5s');
  });
});
