import { expect, test } from '@playwright/test';
import { api, makeSupporter, newPlayer, type ApiPuzzle } from './support.ts';

test("a supporter's You menu leads to Your patterns, which waits for enough solves", async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page, context } = player;

  // Nobody else sees the row, and the page says who it's for.
  await page.goto('/me');
  await expect(page.getByRole('link', { name: /^Your stats/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Your patterns/ })).toHaveCount(0);
  await page.goto('/me/patterns');
  await expect(page.getByRole('heading', { name: 'For supporters' })).toBeVisible();

  // A supporter with nothing kept yet.
  await makeSupporter(request, player);
  await page.goto('/me');
  await page.getByRole('link', { name: /^Your patterns/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your patterns' })).toBeVisible();
  await expect(page.getByText('There are no solves in your account to go by yet')).toBeVisible();

  // One solve, with its log, is kept, and is far too few.
  const puzzle = await api<ApiPuzzle>(request, player, 'GET', '/api/puzzles/random?difficulty=easy');
  const attempt = await api<{ id: number }>(request, player, 'POST', '/api/attempts', { puzzleId: puzzle.id });
  const placements = puzzle.givens.flatMap((v, i) => (v === 0 ? [i] : [])).map((cell, n) => [(n + 1) * 100, cell, puzzle.solution[cell]]);
  await api(request, player, 'POST', `/api/attempts/${attempt.id}/complete`, { grid: puzzle.solution, mistakes: 0, activeMs: 95_000, placements, hints: [] });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Not enough solves to tell yet' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What keeps holding you up' })).toHaveCount(0);
  await page.getByText('How this is worked out').click();
  await expect(page.getByText('clearly more than others about as hard')).toBeVisible();

  await context.close();
});

test('patterns: wins first, then what holds them up, with its lesson and the solves behind it', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;
  // Tens of hard solves are too many to play here (the API's tests do that): this is what it answers after them.
  let counted = 12;
  await page.route('**/api/players/me/patterns', (route) =>
    route.fulfill({
      json: {
        counted,
        notesUnknown: 12,
        unread: 0,
        enough: true,
        wins: [{ strategy: 'INTERSECTION_REMOVAL', times: 14, heldUp: 1, own: 12, puzzles: 11, elsewhere: null, examples: [] }],
        heldUpBy: [
          {
            strategy: 'NAKED_PAIR',
            times: 9,
            heldUp: 7,
            own: 1,
            puzzles: 7,
            elsewhere: 0.07,
            examples: [
              { shareCode: 'ABCD2345', difficulty: 'hard', completedAt: '2026-12-12T12:00:00Z' },
              { shareCode: 'EFGH2345', difficulty: 'expert', completedAt: '2026-12-08T12:00:00Z' },
            ],
          },
        ],
      },
    }),
  );
  await page.goto('/me/patterns');

  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['What you get past on your own', 'What keeps holding you up']);
  await expect(page.getByText('You got past 12 of 14 on your own, across 11 puzzles.')).toBeVisible();
  const pairs = page.getByRole('list', { name: 'What keeps holding you up' }).getByRole('listitem');
  await expect(pairs).toContainText('Naked pairs held you up at 7 of 9, across 7 puzzles. On puzzles like these, techniques about as hard or harder held you up about 1 time in 10.');
  await expect(pairs.getByRole('link', { name: 'Hard, 12 Dec' })).toHaveAttribute('href', '/p/ABCD2345/breakdown');
  await expect(page.getByText("12 solves aren't counted: we don't know when you filled in notes on them, and that can look like being stuck.")).toBeVisible();
  // Few solves: an early read. With more, it isn't said.
  await expect(page.getByText('Early days: this is from 12 solves, so it may change as you solve more.')).toBeVisible();
  // Nothing sticks out sideways, on a phone either.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

  counted = 34;
  await page.reload();
  await expect(page.getByText('From 34 solves kept in your account.')).toBeVisible();
  await expect(page.getByText('Early days:')).toHaveCount(0);

  await pairs.getByRole('link', { name: 'Practice naked pairs' }).click();
  await expect(page).toHaveURL(/\/practice\/NAKED_PAIR$/);
  await expect(page.getByRole('heading', { level: 1, name: /Naked pair/ })).toBeVisible();

  await context.close();
});
