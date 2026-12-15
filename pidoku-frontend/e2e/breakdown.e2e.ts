import { expect, test } from '@playwright/test';
import { api, dailies, enter, fill, makeSupporter, newPlayer, openDaily, solveViaApi } from './support.ts';

test("after a solve, anyone sees what the puzzle needed and their longest think; the comparison is for supporters", async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const { page, context } = await newPlayer(browser);

  await openDaily(page, 'Daily Easy');
  await fill(page, easy);
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How it breaks down' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Techniques it needed' }).getByRole('listitem').first()).toBeVisible();
  // Their own solve, from this browser's record of it: one line.
  await expect(page.getByTestId('longest-think')).toContainText('Longest time spent thinking:');
  await expect(page.getByText('Supporters can set their own solve against the solver')).toBeVisible();
  await expect(page.getByRole('link', { name: /Step through the solve|Compare with the solver/ })).toHaveCount(0);

  await page.goto(`/p/${easy.shareCode}/breakdown`);
  await expect(page.getByRole('heading', { name: "Your solve and the solver's, for supporters" })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Techniques it needed' })).toBeVisible();
  await expect(page.getByText('Longest time spent thinking:')).toBeVisible();

  await context.close();
});

test('the breakdown waits until the puzzle is solved', async ({ browser, request }) => {
  const { hard } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;

  await page.goto(`/p/${hard.shareCode}/breakdown`);
  await expect(page.getByRole('heading', { name: 'Solve it first' })).toBeVisible();

  await context.close();
});

test('a supporter steps through the key moves, or every step, to the solved board', async ({ browser, request }) => {
  const { medium } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  await solveViaApi(request, player, medium);
  const { page, context } = player;

  await page.goto(`/p/${medium.shareCode}/breakdown`);
  const step = page.getByRole('heading', { level: 2, name: /^Step \d+ of \d+/ });
  await expect(step).toBeVisible();
  await expect(step).toContainText(/Key move 1 of \d+/);
  // The board shows where to look.
  await expect(page.getByRole('grid', { name: 'Pidoku board' })).toBeVisible();

  // Every step: the same step stays shown, and the next one is the very next step.
  const stepNumber = async () => Number((await step.textContent())?.match(/^Step (\d+)/)?.[1]);
  const before = await stepNumber();
  await page.getByLabel('Show every step').check();
  await expect(step).not.toContainText('Key move');
  expect(await stepNumber()).toBe(before);
  await page.keyboard.press('ArrowRight');
  await expect(step).toContainText(`Step ${before + 1} of`);
  await page.keyboard.press('ArrowLeft');
  await expect(step).toContainText(`Step ${before} of`);

  // Back to the key moves, and through them to the end.
  await page.getByLabel('Show every step').uncheck();
  for (let i = 0; i < 100 && (await page.getByRole('button', { name: /^Finish/ }).count()) === 0; i++) {
    await page.getByRole('button', { name: /^Next/ }).click();
  }
  await page.getByRole('button', { name: /^Finish/ }).click();
  await expect(page.getByText("That's the whole solve")).toBeVisible();
  await page.getByRole('button', { name: 'From the start' }).click();
  await expect(step).toContainText('Key move 1 of');

  await context.close();
});

test("a supporter compares their solve with the solver's, on this device and from their account on another", async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;

  await openDaily(page, 'Daily Easy');
  const filled = await fill(page, easy);
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(page.getByTestId('longest-think')).toBeVisible();
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  await expect(page.getByRole('tab', { name: 'Your solve' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Your solve as this device recorded it.')).toBeVisible();
  await expect(page.getByText(`${filled.length} digits in`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Techniques: the solver and you' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Solver' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where your time went' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Longest time spent thinking' })).toBeVisible();

  // The replay: from the first move, or straight to a think, to the solved board.
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+|^Solved/ });
  await expect(replay).toContainText(`Move 1 of ${filled.length}`);
  await page.getByRole('button', { name: 'Show' }).first().click();
  await expect(page.getByText(/^You wrote a \d in row \d, column \d/)).toBeVisible();
  await page.getByLabel('Replay position').fill(String(filled.length));
  await expect(replay).toContainText('Solved');

  // The solver's route is the other tab.
  await page.getByRole('tab', { name: "Solver's route" }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^Step \d+ of \d+/ })).toBeVisible();

  // Another browser, same player: no record here, so it comes from the account (digits only).
  const other = await newPlayer(browser, { uid: player.uid });
  await other.page.goto(`/p/${easy.shareCode}/breakdown`);
  await expect(other.page.getByText('Your solve as your account kept it')).toBeVisible();
  await expect(other.page.getByText(`${filled.length} digits in`)).toBeVisible();

  await other.context.close();
  await context.close();
});

test('a supporter who thought long before some digits gets tips from those positions', async ({ browser, request }) => {
  const { easy } = await dailies(request);
  // The solver's route, from another supporter who has solved it: digits placed in its order are
  // each the easiest move on the board as they go in. Thinking long before three of them then gives
  // three tips. (In any other order, two long thinks can have the same easiest move still open, and
  // they'd be one tip; the dailies are random, so that would make the test flaky.)
  const helper = await newPlayer(browser);
  await makeSupporter(request, helper);
  await solveViaApi(request, helper, easy);
  const { steps } = await api<{ steps: { cell: number | null; digit: number | null; notes: number[] | null }[] }>(request, helper, 'GET', `/api/puzzles/${easy.shareCode}/breakdown`);
  const route = steps.filter((s) => s.cell !== null && s.digit !== null && easy.givens[s.cell] === 0);
  expect(new Set(route.map((s) => s.cell)).size, 'the route places every empty cell once').toBe(easy.givens.filter((v) => v === 0).length);
  await helper.context.close();

  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;
  // A fake clock (it drives performance.now(), which the game times with), to think for a minute in no time.
  await page.clock.install();

  await openDaily(page, 'Daily Easy');
  const long = new Set([3, 12, 25].map((i) => route[i].cell));
  for (const { cell, digit } of route) {
    if (long.has(cell)) await page.clock.fastForward('01:00');
    await enter(page, cell!, digit!);
  }
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  const tips = page.getByRole('heading', { name: 'Tips for next time' }).locator('xpath=ancestor::*[.//ol][1]').getByRole('listitem');
  await expect(tips).toHaveCount(3);
  await expect(tips.first()).toContainText(/^You spent 1:0\d before your \d in row \d, column \d\./);
  await expect(tips.first()).toContainText(/It was the easiest move on the board: |An easier move was open: |The board's easiest move then: /);
  await expect(tips.first()).toContainText('Look out for');

  // Show: the replay goes to that moment, with the move that was open marked and explained.
  await tips.first().getByRole('button', { name: 'Show' }).click();
  await expect(page.getByText(/^Look out for this: /)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+/ })).toContainText('Tip: ');

  await context.close();
});
