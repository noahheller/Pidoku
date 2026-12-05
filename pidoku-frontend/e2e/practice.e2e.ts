import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { rulesFor } from '../src/game/rules.ts';
import { api, cell, makeSupporter, newPlayer } from './support.ts';

interface LessonBoard {
  board: number[];
  solution: number[];
  moves: ({ cell: number; digit: number } | { eliminations: { cell: number; digit: number }[] })[];
}

const lessons = JSON.parse(readFileSync(new URL('../src/practice/lessons.json', import.meta.url), 'utf8')) as {
  lessons: { strategy: string; practice: LessonBoard[] }[];
};

/** The combo lessons, as the API serves them to supporters. */
const combos = JSON.parse(readFileSync(new URL('../../pidoku-api/src/main/resources/practice/combos.json', import.meta.url), 'utf8')) as {
  combos: { strategy: string; practice: { first: LessonBoard; then: LessonBoard }[] }[];
};

const FREE_DRILLS = 3;

/** Taps a cell, then a digit, in whichever mode the pad is in (Enter or Note). */
async function tap(page: Page, index: number, digit: number): Promise<void> {
  await cell(page, index).click();
  await page.getByRole('button', { name: new RegExp(`^(Enter|Note) ${digit},`) }).click();
}

test('a lesson walks through an example and three boards, and is recorded as done', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  const lesson = lessons.lessons.find((l) => l.strategy === 'HIDDEN_SINGLE_BOX')!;

  await page.goto('/');
  await page.getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
  await expect(page.getByText(`${FREE_DRILLS} of ${FREE_DRILLS} free drills left`)).toBeVisible();
  await page.getByRole('article').filter({ hasText: 'Hidden single (box)' }).getByRole('link', { name: 'Lesson' }).click();

  await page.getByRole('button', { name: 'See one' }).click();
  await expect(page.getByRole('heading', { name: 'An example' })).toBeVisible();
  await expect(page.getByRole('gridcell', { name: /fill this cell/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Try for yourself' }).click();

  for (const [i, board] of lesson.practice.entries()) {
    const move = board.moves[0] as { cell: number; digit: number };
    const hint = page.getByRole('status', { name: 'Hint' });
    // Every board starts with the first hint, free: the box to look in.
    await expect(hint).toContainText(/Hint 1 of 2: Look at box \d\./);
    if (i === 0) {
      // A single is found from the digits, as in a game: no notes, and no cell marked to give it away.
      await expect(cell(page, move.cell)).toHaveText('');
      await expect(page.getByRole('gridcell', { name: /highlighted/ })).toHaveCount(0);
      // A wrong digit says why (what already rules it out, or that nothing forces it) and lets them try again.
      const other = board.board.findIndex((v, c) => v === 0 && c !== move.cell);
      const wrong = [1, 2, 3, 4, 5, 6, 9].find((d) => d !== board.solution[other])!;
      await tap(page, other, wrong);
      await expect(page.getByRole('alert')).toContainText(new RegExp(`That ${wrong} can’t go there: (row|column|box) \\d already has|Nothing rules a ${wrong} out there`));
      await expect(cell(page, other)).toHaveAccessibleName(/empty/);
    }
    if (i === 1) {
      // The second hint is a step closer, then there's nothing more but Show me.
      await page.getByRole('button', { name: 'Hint', exact: true }).click();
      await expect(hint).toContainText(`Hint 2 of 2: Where can a ${move.digit} go?`);
      await expect(page.getByRole('gridcell', { name: /rules the digit out/ }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Hint', exact: true })).toBeDisabled();
    }
    await tap(page, move.cell, move.digit);
    await expect(page.getByText("That's the hidden single (box).")).toBeVisible();
    await page.getByRole('button', { name: i < lesson.practice.length - 1 ? 'Next board' : 'Finish' }).click();
  }

  await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible();
  // Drills open once the server has the lesson down as done.
  await expect(page.getByRole('link', { name: 'Drill' })).toBeVisible();
  await page.getByRole('link', { name: 'All techniques' }).click();
  const card = page.getByRole('article').filter({ hasText: 'Hidden single (box)' });
  await expect(card.getByText('Lesson done')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Drill' })).toBeVisible();
  await context.close();
});

test('an elimination lesson takes candidates out of the notes and checks them', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  const lesson = lessons.lessons.find((l) => l.strategy === 'NAKED_PAIR')!;
  await page.goto('/practice/NAKED_PAIR');
  await page.getByRole('button', { name: 'See one' }).click();
  await page.getByRole('button', { name: 'Try for yourself' }).click();

  const board = lesson.practice[0];
  const { eliminations } = board.moves[0] as { eliminations: { cell: number; digit: number }[] };
  // A board full of notes says where the pattern is.
  await expect(page.getByText(/^Look at (row|column|box) \d+\. Find the naked pair in the shaded cells\.$/)).toBeVisible();
  // Notes are on from the start, so a tap takes the candidate out.
  await expect(page.getByRole('button', { name: 'Notes on' })).toBeVisible();
  await tap(page, eliminations[0].cell, eliminations[0].digit);
  await page.getByRole('button', { name: /^Check/ }).click();
  await expect(page.getByText("That's the naked pair.")).toBeVisible();
  await context.close();
});

test('combo lessons are locked until you support Pidoku, then go the technique, then the single', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page } = player;
  await page.goto('/practice');
  const section = page.getByRole('region', { name: /Combos/ });
  await expect(section.getByText('X-Wing → single')).toBeVisible();
  await expect(section.getByRole('link', { name: /X-Wing → single/ })).toHaveCount(0);
  await page.goto('/practice/combos/X_WING');
  await expect(page.getByRole('heading', { name: 'A lesson for supporters' })).toBeVisible();

  await makeSupporter(request, player);
  await page.goto('/practice');
  await page.getByRole('region', { name: /Combos/ }).getByRole('link', { name: /X-Wing → single/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'X-Wing → single' })).toBeVisible();
  await page.getByRole('button', { name: 'See one' }).click();
  await expect(page.getByRole('heading', { name: '2. The single it leaves' })).toBeVisible();
  await page.getByRole('button', { name: 'Try for yourself' }).click();

  const combo = combos.combos.find((c) => c.strategy === 'X_WING')!;
  for (const [i, board] of combo.practice.entries()) {
    const { eliminations } = board.first.moves[0] as { eliminations: { cell: number; digit: number }[] };
    await tap(page, eliminations[0].cell, eliminations[0].digit);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(page.getByText("That's the X-Wing.")).toBeVisible();
    await page.getByRole('button', { name: 'Now find the single' }).click();
    // The single is found on the notes the X-Wing left, written with Notes off.
    await expect(page.getByRole('button', { name: 'Notes off' })).toBeVisible();
    const single = board.then.moves[0] as { cell: number; digit: number };
    await tap(page, single.cell, single.digit);
    await expect(page.getByText(/^That's the (naked single|hidden single)/)).toBeVisible();
    await page.getByRole('button', { name: i < combo.practice.length - 1 ? 'Next board' : 'Finish' }).click();
  }
  await expect(page.getByText('Combo done')).toBeVisible();
  await page.goto('/practice');
  await expect(page.getByRole('region', { name: /Combos/ }).getByRole('link', { name: /X-Wing → single/ })).toContainText('done');
  await player.context.close();
});

test('reading the board explains the marks, and is then a quieter link', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await page.goto('/practice');
  await page.getByRole('link', { name: /Start here: reading the board/ }).click();

  for (const title of ['Notes', 'Light yellow: where to look', 'Yellow: the pattern', 'Dashed outline: candidates come out', 'Solid outline: the cell to fill']) {
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByRole('heading', { level: 2, name: 'Answering' })).toBeVisible();
  await page.getByRole('link', { name: 'All techniques' }).click();

  await expect(page.getByRole('link', { name: /Start here/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'What the shading on a board means' })).toBeVisible();
  await context.close();
});

test("a profile shows the lessons someone has finished as badges, and whether they're a supporter", async ({ browser, request }) => {
  const bob = await newPlayer(browser, { google: true });
  const { id: bobId } = await api<{ id: number }>(request, bob, 'PATCH', '/api/players/me', { displayName: 'Badge Bob', profileVisibility: 'public' });
  await api(request, bob, 'PUT', '/api/practice/lessons/HIDDEN_SINGLE_BOX');
  await api(request, bob, 'PUT', '/api/practice/lessons/X_WING');
  await makeSupporter(request, bob);

  const alice = await newPlayer(browser, { google: true });
  await alice.page.goto(`/players/${bobId}`);
  await expect(alice.page.getByRole('heading', { level: 1, name: 'Badge Bob' })).toBeVisible();
  await expect(alice.page.getByText('Supporter', { exact: true })).toBeVisible();
  const badges = alice.page.getByRole('region', { name: 'Lessons' });
  await expect(badges).toContainText('2 of 11');
  await expect(badges.getByRole('listitem', { name: /^Hidden single \(box\): lesson finished/ })).toBeVisible();
  await expect(badges.getByRole('listitem', { name: 'Naked pair: not yet' })).toBeVisible();
  // Someone else's badges still to earn aren't links.
  await expect(badges.getByRole('link')).toHaveCount(0);

  // Your own, with none yet, points you at Practice, and each badge at its lesson.
  const { id: aliceId } = await api<{ id: number }>(request, alice, 'GET', '/api/players/me');
  await alice.page.goto(`/players/${aliceId}`);
  const own = alice.page.getByRole('region', { name: 'Lessons' });
  await expect(own).toContainText('0 of 11');
  await expect(alice.page.getByText('Supporter', { exact: true })).toHaveCount(0);
  await own.getByRole('listitem', { name: 'Naked pair: not yet' }).getByRole('link').click();
  await expect(alice.page).toHaveURL(/\/practice\/NAKED_PAIR$/);
  await bob.context.close();
  await alice.context.close();
});

/** A hidden single in a box on a drill board: a box with as many cells left for a digit as it still needs. */
function hiddenSingleBox(board: number[], notes: number[]): { cell: number; digit: number } {
  const rules = rulesFor(9);
  for (const box of rules.units.slice(18)) {
    for (const digit of rules.digits) {
      const placed = box.filter((i) => board[i] === digit).length;
      const needed = rules.frequency[digit] - placed;
      const spots = box.filter((i) => board[i] === 0 && notes[i] & (1 << digit));
      if (needed > 0 && spots.length === needed) return { cell: spots[0], digit };
    }
  }
  throw new Error('No hidden single in a box on this board');
}

test('drills open once the lesson is done, then come from the server, a few a day for free', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page, context } = player;
  const drill = () => page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/practice/drills');

  // Locked until the lesson is done, on the card and on the drill page itself.
  await page.goto('/practice');
  await expect(page.getByRole('article').filter({ hasText: 'Hidden single (box)' }).getByLabel('Drill: finish the lesson first')).toBeVisible();
  await page.goto('/practice/HIDDEN_SINGLE_BOX/drill');
  await expect(page.getByRole('heading', { name: 'Finish the lesson first' })).toBeVisible();
  await api(request, player, 'PUT', '/api/practice/lessons/HIDDEN_SINGLE_BOX');

  let started = drill();
  await page.reload();
  let body = (await (await started).json()) as { board: number[]; notes: number[]; drillsLeft: number };
  expect(body.drillsLeft).toBe(FREE_DRILLS - 1);

  // The first one solved after a hint, the rest given up on.
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Hint' })).toContainText('Hint 1 of 2');
  const move = hiddenSingleBox(body.board, body.notes);
  await tap(page, move.cell, move.digit);
  await expect(page.getByText("That's the hidden single (box).")).toBeVisible();

  for (let i = 1; i < FREE_DRILLS; i++) {
    started = drill();
    await page.getByRole('button', { name: 'Next drill' }).click();
    body = (await (await started).json()) as typeof body;
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.getByText("Here's the hidden single (box).")).toBeVisible();
  }

  await expect(page.getByText('That was your last free drill for now')).toBeVisible();
  await page.getByRole('button', { name: 'Next drill' }).click();
  await expect(page.getByRole('heading', { name: /free drills for now/ })).toBeVisible();

  await page.getByRole('link', { name: 'Practice', exact: true }).first().click();
  await expect(page.getByText(/No free drills left for now: the next comes/)).toBeVisible();
  // Solved, but not on the first try: it took a hint.
  await expect(page.getByRole('article').filter({ hasText: 'Hidden single (box)' }).getByText('1 / 3 drills solved')).toHaveAttribute('title', '0 first try');
  await context.close();
});
