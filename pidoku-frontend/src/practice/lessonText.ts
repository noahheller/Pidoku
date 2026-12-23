/**
 * What each practice lesson says about its technique, before the worked example. Written for
 * someone meeting the technique for the first time: the idea in plain words, then short bullets.
 * A technique that comes in more than one form (intersection removal's pointing and claiming, an X-Wing in rows or in
 * columns) gets a bullet per form rather than one sentence covering both.
 *
 * Plain words over jargon: "notes" not "candidates", "a row, column or box" not "a unit", and
 * "already has that digit (a 1 or 5: both of them)" rather than counting copies. The one term
 * that earns its keep ("sees", for the W-Wing) is spelled out first. Steps the player follows in
 * order are marked `steps`, and shown numbered.
 *
 * Hints keep their own one-sentence wording in game/strategies.ts; this is longer on purpose.
 */

import { techniqueNoun } from '../game/practice';

/** A bullet: plain text, or text with a bold label in front ("Pointing: ..."). */
export type LessonPoint = string | { label: string; text: string };

export interface LessonText {
  /** One short sentence, for the technique's card on the Practice page. */
  summary: string;
  /** The idea, in a sentence or two. */
  idea: string;
  /** Headed lists: the forms it takes, what comes out, and how to spot it (numbered, as `steps`). */
  sections: { title: string; points: LessonPoint[]; steps?: boolean }[];
  /** What π's digits change: 1 and 5 twice per row, column and box, the rest once. */
  pi?: string;
}

const LESSON_TEXT: Record<string, LessonText> = {
  HIDDEN_SINGLE_BOX: {
    summary: 'A box has only one cell left where a digit can go.',
    idea: 'Pick a box and a digit it still needs. If only one empty cell in the box can take that digit, write it there.',
    sections: [
      {
        title: 'A cell can’t take the digit when',
        points: ['Its row already has that digit (a 1 or 5: both of them).', 'Its column already has that digit (a 1 or 5: both of them).'],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: [
          'Pick a digit that’s already on the board a lot.',
          'Choose a box that still needs it.',
          'Follow the rows and columns that already have that digit through the box, crossing off the cells they pass.',
          'If only one empty cell is left, the digit goes there.',
        ],
      },
    ],
    pi: 'A 1 or 5 goes twice in every row, column and box, so a row with one 5 doesn’t block a 5 until it has both.',
  },
  HIDDEN_SINGLE_LINE: {
    summary: 'A row or column has only one cell left where a digit can go.',
    idea: 'Like the box version, but along a row or column: pick a digit it still needs. If only one empty cell can take it, write it there.',
    sections: [
      {
        title: 'A cell can’t take the digit when',
        points: [
          'Its box already has that digit (a 1 or 5: both of them).',
          'Looking along a row: the cell’s column already has that digit.',
          'Looking down a column: the cell’s row already has that digit.',
        ],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Pick a row or column with only a few empty cells.', 'Work out which digits it still needs.', 'For each one, check the empty cells. If only one can take it, write it there.'],
      },
    ],
    pi: 'A row needs two 1s and two 5s. If it has no 5 yet and only two cells can take a 5, both get one.',
  },
  NAKED_SINGLE: {
    summary: 'A cell has only one digit left that can go in it.',
    idea: 'Pick an empty cell and cross off every digit its row, column and box have used up. If only one digit is left, write it in.',
    sections: [
      {
        title: 'A digit is used up for a cell when',
        points: [
          { label: '2, 3, 4, 6 and 9', text: 'its row, column or box already has one.' },
          { label: '1 and 5', text: 'its row, column or box already has two. One isn’t enough.' },
        ],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Pick a cell whose row, column and box are mostly full.', 'Go through 1, 2, 3, 4, 5, 6 and 9, crossing off each one that’s used up.', 'If only one is left, write it in.'],
      },
    ],
    pi: 'There’s no 7 or 8, so there are only seven digits to check.',
  },
  NAKED_PAIR: {
    summary: 'Two cells with the same two notes take those digits away from the rest of their row, column or box.',
    idea: 'Two cells in the same row, column or box can only be the same two digits, like 2 or 9. One is the 2 and the other the 9, so no other cell there can be either.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Two cells whose notes are the same two digits and nothing else, like 2 9 and 2 9.', 'Both in the same row, column or box.'],
      },
      { title: 'What comes out', points: ['Those two digits, from the notes of every other cell in that row, column or box.'] },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Look for cells with just two notes.', 'Find two with the same two notes in one row, column or box.', 'Take those digits out of the other cells there.'],
      },
    ],
    pi: 'The row, column or box must need just one of each digit. Two cells with notes 1 5 aren’t a pair if it still needs both its 5s.',
  },
  TWIN_SPLIT: {
    summary: 'A row, column or box needs two 1s or two 5s from three places, but two of those places can only take one, so the third gets the other.',
    idea: 'Say row 6 has no 5 yet, and only three cells can take one. Two of them are in a box that already has a 5, so only one of those two can be a 5. The other 5 goes in the third cell.',
    sections: [
      {
        title: 'What it looks like',
        points: [
          'A row, column or box with no 1 yet, or no 5 yet.',
          'Only three cells in it can take that digit.',
          'Two of the three share a box (or a row or column) that already has one of that digit.',
        ],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: [
          'Find a row, column or box with no 5 yet (or no 1).',
          'Find the cells that can take a 5. Look for exactly three.',
          'Check whether two of them share a box, row or column that already has a 5.',
          'If they do, write a 5 in the third cell.',
        ],
      },
    ],
    pi: 'This one only happens in Pidoku: in Sudoku no row, column or box needs a digit twice.',
  },
  INTERSECTION_REMOVAL: {
    summary: 'A digit’s only places in a box all lie in one row or column, or the other way around.',
    idea: 'A box and a row (or column) overlap in three cells. If one of them can only put a digit in those three cells, the other can’t have that digit anywhere else.',
    sections: [
      {
        title: 'Two ways it shows up',
        points: [
          { label: 'Pointing', text: 'In a box, all the digit’s notes are in one row (or column). Take it out of the rest of that row.' },
          { label: 'Claiming', text: 'In a row (or column), all the digit’s notes are in one box. Take it out of the rest of that box.' },
        ],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: [
          'Pick a digit and look at its notes in one box.',
          'All in one row or column? Take the digit out of that row or column outside the box.',
          'Then try it the other way: a row’s notes for the digit, all in one box, clear the rest of that box.',
        ],
      },
    ],
    pi: 'For a 1 or 5, count how many each still needs. It only works when the side with its notes in the overlap needs at least as many as the other.',
  },
  HIDDEN_PAIR: {
    summary: 'Two digits fit only in the same two cells, so those cells lose their other notes.',
    idea: 'A row, column or box still needs two digits, say 3 and 6, and both fit only in the same two cells. Those cells must be the 3 and the 6, so their other notes can go.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Two digits that, in one row, column or box, only appear in the notes of the same two cells.', 'Those cells have other notes too. That’s what hides it.'],
      },
      { title: 'What comes out', points: ['Every other note in those two cells.'] },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Pick a row, column or box and go through the digits it still needs.', 'For each digit, find the cells that can take it.', 'Two digits that fit only in the same two cells are a hidden pair.'],
      },
    ],
    pi: 'A 5 needed twice fills two cells by itself. So a 2, and a 5 needed twice, that fit only in the same three cells fill all three.',
  },
  NAKED_TRIPLE: {
    summary: 'Three cells whose notes only use three digits take those digits away from the rest of their row, column or box.',
    idea: 'Three cells in the same row, column or box whose notes only use three digits between them, like 2 6, 6 9 and 2 9. They take those three digits, so no other cell there can.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Three cells whose notes only use three digits, like 2 6, 6 9 and 2 9.', 'A cell doesn’t need all three digits. Two each is enough.', 'All three cells in the same row, column or box.'],
      },
      { title: 'What comes out', points: ['Those three digits, from the notes of every other cell in that row, column or box.'] },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Look for cells with just two or three notes.', 'Find three in one row, column or box whose notes only use three digits.', 'Take those digits out of the other cells there.'],
      },
    ],
    pi: 'As with a pair, the row, column or box must need just one of each digit, not two 1s or two 5s.',
  },
  HIDDEN_TRIPLE: {
    summary: 'Three digits fit only in the same three cells, so those cells lose their other notes.',
    idea: 'A row, column or box still needs three digits, and they only fit in the same three cells. Those cells must hold them, so their other notes can go.',
    sections: [
      {
        title: 'What it looks like',
        points: [
          'Three digits that, in one row, column or box, only fit in the same three cells.',
          'A digit doesn’t have to fit in all three cells.',
          'The cells have other notes too, which hide the pattern.',
        ],
      },
      { title: 'What comes out', points: ['Every other note in those three cells.'] },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Pick a row, column or box with plenty of notes.', 'For each digit it still needs, find the cells that can take it.', 'Look for three digits that, together, only fit in three cells.'],
      },
    ],
    pi: 'A 1 or 5 needed twice fills two cells. So three digits, one of them a 5 needed twice, can fill four cells.',
  },
  X_WING: {
    summary: 'A digit’s notes in two rows line up in the same two columns, so it comes out of the rest of those columns.',
    idea: 'In two rows, a digit has only two places each, and they line up in the same two columns: the corners of a rectangle. Each column gets its digit at a corner, so it can’t go anywhere else in those columns.',
    sections: [
      {
        title: 'Two ways it shows up',
        points: [
          { label: 'In rows', text: 'Two rows each have the digit’s notes in just two cells, in the same two columns. Take it out of the rest of those columns.' },
          { label: 'In columns', text: 'Two columns each have the digit’s notes in just two cells, in the same two rows. Take it out of the rest of those rows.' },
        ],
      },
      {
        title: 'How to spot it',
        steps: true,
        points: ['Pick a digit and find rows where its notes appear exactly twice.', 'Look for two of those rows with the notes in the same two columns.', 'Take the digit out of every other cell in those two columns.'],
      },
    ],
    pi: 'Only for 2, 3, 4, 6 and 9. A 1 or 5 can go twice in a row, so the corners don’t settle it.',
  },
  W_WING: {
    summary: 'Two cells with the same two notes, linked by a digit with only two places, rule the other digit out of any cell that sees both.',
    idea: 'Two far-apart cells can each only be 2 or 9. A row, column or box links them: its only two places for a 2 each see one of them. So one of the two cells is a 9, and a cell that sees both can’t be a 9.',
    sections: [
      { title: 'A word first', points: [{ label: 'Sees', text: 'two cells see each other when they share a row, column or box.' }] },
      {
        title: 'The parts',
        points: [
          { label: 'The pair', text: 'two cells with the same two notes, like 2 9, that don’t see each other.' },
          { label: 'The link', text: 'a row, column or box with only two places for the 2. Each place sees one of the pair.' },
          { label: 'The target', text: 'any cell that sees both of the pair. It loses the 9.' },
        ],
      },
      {
        title: 'Why it works',
        steps: true,
        points: ['One of the link’s two places has to be the 2.', 'The pair cell that sees it can’t be a 2 as well, so it’s a 9.', 'Either way one of the pair is a 9, so the target can’t be.'],
      },
    ],
    pi: 'Only for 2, 3, 4, 6 and 9, which go once in every row, column and box.',
  },
};

/** The lesson's wording for a technique, or null if it has none. */
export function lessonText(strategy: string): LessonText | null {
  return LESSON_TEXT[strategy] ?? null;
}

/** The techniques with lesson wording, for tests. */
export const WORDED_LESSONS = Object.keys(LESSON_TEXT);

/** "X-Wing → single": a combo lesson's name. */
export function comboTitle(name: string): string {
  return `${name} → single`;
}

/** How a combo lesson names its technique inside a sentence: "the X-Wing", "the naked pair". */
export function comboSubject(name: string): string {
  return `the ${techniqueNoun(name)}`;
}

/** What a combo lesson (the technique, then the single it leaves) says before its example. */
export function comboText(name: string): LessonText {
  const subject = comboSubject(name);
  return {
    summary: `Find ${subject}, then the single it leaves.`,
    idea: `${capitalize(subject)} doesn’t fill a cell by itself, but the notes it takes out often leave a single right away. That’s how the two come in a real solve, and here you find both.`,
    sections: [
      {
        title: 'How it goes',
        steps: true,
        points: [
          `Find ${subject} in the shaded cells, take out the notes it rules out, and press Check.`,
          'The board keeps its notes, without the ones you took out. The cells that lost one are dashed.',
          'Find the single that leaves, then tap its cell and the digit.',
        ],
      },
      {
        title: 'Where the single shows up',
        points: [
          { label: 'Naked single', text: 'a dashed cell is down to one note.' },
          { label: 'Hidden single', text: 'the digit you took out now has only one place left in a row, column or box.' },
        ],
      },
    ],
    pi: 'A row, column or box with no 5 yet and only two places left for a 5 fills both (the same for a 1).',
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
