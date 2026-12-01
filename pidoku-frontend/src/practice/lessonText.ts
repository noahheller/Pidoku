/**
 * What each practice lesson says about its technique, before the worked example. Written for
 * someone meeting the technique for the first time: the idea in plain words, then short bullets.
 * A technique that comes in more than one form (intersection removal's pointing and claiming, an X-Wing in rows or in
 * columns) gets a bullet per form rather than one sentence covering both.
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
  /** Headed lists of bullets: the forms it takes, what comes out, how to spot it. */
  sections: { title: string; points: LessonPoint[] }[];
  /** What π's digits change: 1 and 5 twice per row, column and box, the rest once. */
  pi?: string;
}

const LESSON_TEXT: Record<string, LessonText> = {
  HIDDEN_SINGLE_BOX: {
    summary: 'A box has only one cell left where a digit can go.',
    idea: 'Pick a box and a digit it still needs. If only one cell in the box can take that digit, it goes there.',
    sections: [
      {
        title: 'A cell is ruled out when',
        points: ['It’s already filled.', 'Its row already has all the copies of the digit it allows.', 'Its column already has all the copies of the digit it allows.'],
      },
      {
        title: 'How to spot it',
        points: [
          'Take one digit at a time, starting with one that’s already on the board a lot.',
          'For each box still missing it, follow the rows and columns that hold it through the box.',
          'If they cross out every empty cell but one, that’s the cell.',
        ],
      },
    ],
    pi: 'A row with one 5 can still take another, so it only rules a 5 out once it has both. And a box missing both its 5s, with exactly two cells left for a 5, fills both.',
  },
  HIDDEN_SINGLE_LINE: {
    summary: 'A row or column has only one cell left where a digit can go.',
    idea: 'The same idea as in a box, but along a row or column: a digit it still needs has only one cell left.',
    sections: [
      {
        title: 'A cell is ruled out when',
        points: [
          'It’s already filled.',
          'Its box already has all the copies of the digit it allows.',
          'The line crossing it (the column, if you’re looking along a row) already has all the copies it allows.',
        ],
      },
      {
        title: 'How to spot it',
        points: ['Pick a row or column with only a few empty cells.', 'Work out which digits it still needs.', 'For each one, check the empty cells. If only one can take it, it goes there.'],
      },
    ],
    pi: 'A row needs two 1s and two 5s. If it’s missing both copies and only two cells can take the digit, both get it.',
  },
  NAKED_SINGLE: {
    summary: 'A cell has only one digit left that can go in it.',
    idea: 'Look at one empty cell. If every digit but one is used up by its row, column or box, the digit left goes in the targeted cell.',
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
        points: ['Pick a cell whose row, column and box are mostly full.', 'Go through 1, 2, 3, 4, 5, 6 and 9, and cross off each one that’s used up.', 'If only one survives, write it in.'],
      },
    ],
    pi: 'There’s no 7 or 8, so only seven digits to check per cell.',
  },
  NAKED_PAIR: {
    summary: 'Two cells only have the same two candidates, so the candidates are eliminated from the rest of their row, column or box.',
    idea: 'Two cells in the same row, column or box can only be the same two digits. Between them they take both, so no other cell there can.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Two cells whose notes are the same two digits and nothing else, like 2 9 and 2 9.', 'Both in the same row, column or box.'],
      },
      { title: 'What comes out', points: ['Those two digits, from every other cell in that row, column or box.'] },
    ],
    pi: 'The unit has to need exactly two copies of the pair’s digits. Two cells with notes 1 5 aren’t a pair in a row that still needs both its 5s: they could be 5 and 5.',
  },
  TWIN_SPLIT: {
    summary: 'A unit needs both its 1s or 5s in three spots, but two of the spots can’t both take one, so the third does.',
    idea: 'A row, column or box still missing both its 5s needs two of its spots for a 5. If two of those spots can only hold one 5 between them, the other 5 has to go in the spot that’s left.',
    sections: [
      {
        title: 'What it looks like',
        points: [
          'A row, column or box missing both its 1s or both its 5s.',
          'Only three cells in it can take that digit.',
          'Two of the three share a box (or a row or column) that already has one copy, so it has room for just one more.',
        ],
      },
      {
        title: 'Why it works',
        points: ['The unit needs two copies, from three spots.', 'The two spots that share a unit can hold only one of them.', 'So the third spot holds the other: write it in.'],
      },
      {
        title: 'How to spot it',
        points: ['Find a row, column or box with no 5 yet (or no 1).', 'Mark where a 5 could go. If there are three spots, check the boxes, rows and columns they share.'],
      },
    ],
    pi: 'This one only exists in Pidoku. In Sudoku a unit never needs two of a digit, so the twin split can’t happen there.',
  },
  INTERSECTION_REMOVAL: {
    summary: 'The only locations a digit can be placed all lie in one row or column, or the other way round.',
    idea: 'A box and a row (or column) overlap in three cells. When one of them can only put a digit in that overlap, the other gets its copy there too.',
    sections: [
      {
        title: 'Two ways it shows up',
        points: [
          {
            label: 'Pointing',
            text: 'In a box, a digit’s places all lie in one row or column. The box’s copy lands in that line, so the digit leaves the rest of the line.',
          },
          {
            label: 'Claiming',
            text: 'In a row or column, a digit’s places all lie in one box. The line’s copy lands in that box, so the digit leaves the rest of the box.',
          },
        ],
      },
      {
        title: 'How to spot it',
        points: [
          'Pick a digit and look at where its notes are in one box.',
          'All in one row or column? Look along that line outside the box: those notes can go.',
          'Then the other way: all of a row’s notes for a digit inside one box clear the rest of that box.',
        ],
      },
    ],
    pi: 'For a 1 or 5, count copies: it only works when the overlap gives the other unit every copy it still needs.',
  },
  HIDDEN_PAIR: {
    summary: 'Two digits fit only in the same two cells, so those cells lose their other notes.',
    idea: 'A row, column or box still needs two digits, and both can only go in the same two cells. Those cells must have them, so their other notes can go.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Two digits that, in this unit, only appear in the notes of the same two cells.', 'Those cells have other notes too. That’s what hides it.'],
      },
      { title: 'What comes out', points: ['Every other note in those two cells.'] },
      {
        title: 'How to spot it',
        points: ['Pick a row, column or box and go through the digits it still needs.', 'For each one, note which cells can take it.', 'Two digits with the same two cells are a hidden pair.'],
      },
    ],
    pi: 'Count copies, not digits. A 5 the unit needs twice counts as two, so a 5 and a 2 that fit only in the same three cells fill all three.',
  },
  NAKED_TRIPLE: {
    summary: 'Three cells only have the same two candidates, so the candidates are eliminated from the rest of their row, column or box.',
    idea: 'Three cells in the same row, column or box whose notes, put together, only use three digits. Between them they take those three, so no other cell there can.',
    sections: [
      {
        title: 'What it looks like',
        points: ['Three cells whose notes come from just three digits, like 2 6, 6 9 and 2 9.', 'A cell doesn’t need all three digits. Two each is enough.', 'All three cells in the same row, column or box.'],
      },
      { title: 'What comes out', points: ['Those three digits, from every other cell in that row, column or box.'] },
    ],
    pi: 'As with a pair, the unit has to need exactly three copies of those digits.',
  },
  HIDDEN_TRIPLE: {
    summary: 'Three digits fit only in the same three cells, so those cells lose their other notes.',
    idea: 'A row, column or box still needs three digits, and they can only go in the same three cells. Those cells must have them, so their other notes can go.',
    sections: [
      {
        title: 'What it looks like',
        points: [
          'Three digits whose only places in the unit are the same three cells.',
          'A digit doesn’t have to fit in all three cells.',
          'The cells have other notes too, which hide the pattern.',
        ],
      },
      { title: 'What comes out', points: ['Every other note in those three cells.'] },
      {
        title: 'How to spot it',
        points: ['Pick a row, column or box with plenty of notes.', 'For each digit it still needs, list the cells that can take it.', 'Look for three digits whose cells, put together, are only three cells.'],
      },
    ],
    pi: 'Count copies, not digits: a 1 or 5 needed twice counts as two, so three digits can fill four cells.',
  },
  X_WING: {
    summary: 'A digit candidates in two rows line up in two columns. That digit can be eliminated everywhere else in those rows and columns',
    idea: 'A digit has just two places left in each of two rows, and they line up in the same two columns: the corners of a rectangle. It goes on opposite corners, so either way each column gets its copy there.',
    sections: [
      {
        title: 'Two ways it shows up',
        points: [
          { label: 'In rows', text: 'Two rows each have only two places for the digit, in the same two columns. It comes out of every other cell in those two columns.' },
          { label: 'In columns', text: 'Two columns each have only two places for the digit, in the same two rows. It comes out of every other cell in those two rows.' },
        ],
      },
      {
        title: 'How to spot it',
        points: ['Pick a digit and find rows where its notes appear exactly twice.', 'Look for two such rows with the notes in the same two columns.', 'Then take the digit out of the rest of those columns.'],
      },
    ],
    pi: 'Only for 2, 3, 4, 6 and 9. A 1 or 5 can go twice in a row, so the corners don’t settle it.',
  },
  W_WING: {
    summary: 'Two matching two-candidate cells, linked through a digit with two places left, rule a digit out where both are seen.',
    idea: 'Two cells far apart can each only be, say, 2 or 9. A row, column or box links them: its only two places for a 2 each see one of them. One of the two cells has to be 9, so a cell that sees both can’t be.',
    sections: [
      {
        title: 'The parts',
        points: [
          { label: 'The pair', text: 'Two cells whose notes are the same two digits, like 2 9, that don’t share a row, column or box.' },
          { label: 'The link', text: 'A row, column or box with only two places left for one of those digits (the 2), each sharing a row, column or box with one of the pair.' },
          { label: 'The target', text: 'Any cell that sees both of the pair, sharing a row, column or box with each. It loses the other digit (the 9).' },
        ],
      },
      {
        title: 'Why it works',
        points: ['One of the link’s two places is the 2.', 'The pair cell that sees it can’t be 2 as well, so it’s 9.', 'So at least one of the pair is 9, and the target, seeing both, can’t be.'],
      },
    ],
    pi: 'Only for 2, 3, 4, 6 and 9, which appear once per row, column and box.',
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
    idea: `${capitalize(subject)} doesn’t fill a cell by itself, but the candidates it takes out often leave a single straight away. In a real solve that’s how the two come: here you find both.`,
    sections: [
      {
        title: 'How it goes',
        points: [
          `Find ${subject} in the shaded area. Take out the candidates it rules out, and press Check.`,
          'The board keeps its notes, now without those candidates.',
          'Look at the cells that just lost a note, and at their rows, columns and boxes. Somewhere there is now a single. Write it in with Notes off.',
        ],
      },
      {
        title: 'Where the single shows up',
        points: [
          { label: 'Naked single', text: 'A cell that lost a note is down to one.' },
          { label: 'Hidden single', text: 'The digit that came out now has only one place left in a row, column or box.' },
        ],
      },
    ],
    pi: 'A row, column or box still missing both its 1s or both its 5s, with just two places left for that digit, fills both.',
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
