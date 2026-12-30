import { expect, test, type Page } from '@playwright/test';
import { madeUpDigits, madeUpSolves } from './madeUpSolves.ts';
import { api, makeSupporter, newPlayer, solveViaApi, type ApiPuzzle } from './support.ts';

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Answers for the page's solves (and the Lab's digits), in place of the API's. */
async function withSolves(page: Page, count: number, supporter: boolean): Promise<void> {
  await page.route('**/api/players/me/stats/solves?*', (route) => route.fulfill({ json: madeUpSolves(count, { supporter }) }));
  await page.route('**/api/players/me/stats/digits', (route) => route.fulfill({ json: madeUpDigits(24) }));
}

test('the stats page sums up solves per difficulty, and remembers its switches', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page, context } = player;
  // Nothing finished yet: no charts, and nothing broken.
  await page.goto('/me/stats');
  await expect(page.getByText("You haven't solved a puzzle yet.")).toBeVisible();
  await expect(page.getByRole('img')).toHaveCount(0);

  // One random easy solved (through the API), with no mistakes.
  const puzzle = await api<ApiPuzzle>(request, player, 'GET', '/api/puzzles/random?difficulty=easy');
  await solveViaApi(request, player, puzzle);

  // From the You page's menu, where the row's name includes its line of detail.
  await page.goto('/me');
  await page.getByRole('link', { name: /^Your stats/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your stats' })).toBeVisible();
  const easy = page.getByRole('list', { name: 'By difficulty' }).getByRole('listitem').filter({ hasText: 'easy' });
  await expect(easy).toContainText('1 solve');
  await expect(easy).toContainText('100%');
  const digits = puzzle.givens.filter((v) => v === 0).length;
  await expect(page.getByText(`You've written ${digits} digits. Lined up, that's π to ${digits - 1} decimal places.`)).toBeVisible();
  // One solve makes a chart too.
  await expect(page.getByRole('img', { name: /^Your times, solve by solve/ })).toBeVisible();

  // Dailies only: none yet.
  await page.getByRole('tab', { name: 'Dailies' }).click();
  await expect(page.getByText("You haven't solved a daily yet.")).toBeVisible();

  // Both switches are remembered.
  await page.getByLabel('Include assisted solves').check();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Dailies' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Include assisted solves')).toBeChecked();
  await context.close();
});

test('everyone gets the graphs; the controls and the Lab are for supporters', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await withSolves(page, 90, false);
  await page.goto('/me/stats');
  for (const name of [/^Play time by day/, /^Puzzles finished by hour/, /^Puzzles finished by weekday/, /^Your times, solve by solve/, /solves by time/]) {
    await expect(page.getByRole('img', { name })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Your π odometer' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Curiosities' })).toBeVisible();
  await expect(page.getByText('Tune', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Support Pidoku' })).toBeVisible();
  expect(await sideways(page)).toBe(0);

  // A dot leads to its puzzle, by keyboard too.
  const chart = page.getByRole('img', { name: /^Your times, solve by solve/ });
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('link', { name: 'Open the puzzle' })).toHaveAttribute('href', '/p/ABCD2345');

  await page.goto('/me/stats/lab');
  await expect(page.getByRole('heading', { name: 'For supporters' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your learning curve' })).toHaveCount(0);
  await context.close();
});

test('the times chart goes back as far as asked, zooms in, and shows total or raw times', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await withSolves(page, 90, false);
  await page.goto('/me/stats');
  const chart = page.getByRole('img', { name: /^Your times, solve by solve/ });
  const shown = async () => Number(/over (\d+) solve/.exec((await chart.getAttribute('aria-label')) ?? '')?.[1]);
  const all = await shown();

  // A time frame, remembered.
  await page.getByRole('tab', { name: '90 days' }).click();
  await expect(chart).toHaveAccessibleName(/in the last 90 days/);
  const recent = await shown();
  expect(recent).toBeLessThan(all);
  await page.reload();
  await expect(page.getByRole('tab', { name: '90 days' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'All time' }).click();
  expect(await shown()).toBe(all);

  // By button and by key.
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await shown()).toBe(Math.ceil(all / 2));
  await chart.focus();
  await page.keyboard.press('-');
  expect(await shown()).toBe(all);

  // By dragging over the middle of it.
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect(chart).toHaveAccessibleName(/in this stretch/);
  expect(await shown()).toBeLessThan(all / 2);
  await page.getByRole('button', { name: 'Reset zoom' }).click();
  expect(await shown()).toBe(all);
  expect(await sideways(page)).toBe(0);

  // Raw times leave out the penalties, on the cards too.
  const cards = page.getByRole('list', { name: 'By difficulty' });
  const total = await cards.innerText();
  await page.getByRole('tab', { name: 'Raw' }).click();
  await expect(page.getByText(/^Only your first solve of each puzzle counts\. Raw times/)).toBeVisible();
  expect(await cards.innerText()).not.toBe(total);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true');
  await context.close();
});

test('a supporter tunes the times chart, and it stays tuned', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await withSolves(page, 90, true);
  await page.goto('/me/stats');
  const chart = () => page.getByRole('img', { name: /^Your times, solve by solve/ });
  await expect(chart()).toHaveAccessibleName(/Your median is/);
  await expect(chart()).not.toHaveAccessibleName(/left out/);
  const best = page.getByRole('list', { name: 'By difficulty' });
  const before = await best.innerText();

  await page.getByText('Tune', { exact: true }).click();
  await page.getByLabel('Outliers').selectOption("Tukey's fences");
  await page.getByLabel('Average', { exact: true }).selectOption('Geometric mean');
  await page.getByLabel('Logarithmic time axis').check();
  await page.getByLabel(/^Strictness/).fill('1');
  await expect(chart()).toHaveAccessibleName(/Your geometric mean is .* with \d+ left out/);
  // Bests and counts don't move.
  expect(await best.innerText()).toBe(before);

  // The slider's notch at π.
  await page.getByLabel(/^Strictness/).fill('3.1');
  await expect(page.getByLabel('Strictness: k = π')).toBeVisible();
  expect(await sideways(page)).toBe(0);

  await page.reload();
  await expect(chart()).toHaveAccessibleName(/Your geometric mean is/);
  await page.getByText('Tune', { exact: true }).click();
  await expect(page.getByLabel('Strictness: k = π')).toBeVisible();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(chart()).toHaveAccessibleName(/Your median is/);
  await context.close();
});

test('the Lab: a new supporter hears what it needs, and one with months of solves gets it all', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page, context } = player;
  await makeSupporter(request, player);

  // The real API: nothing solved yet.
  await page.goto('/me');
  await page.getByRole('link', { name: /^The Lab/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Lab' })).toBeVisible();
  await expect(page.getByText('Your solve times know what π is.')).toBeVisible();
  await expect(page.getByText('You have 0.')).toBeVisible();
  await expect(page.getByText("You don't have any yet").first()).toBeVisible();

  await withSolves(page, 90, true);
  await page.reload();
  await expect(page.getByText(/Your solves say π is/)).toBeVisible();
  // The π walk opens finished; playing it starts over, pauses, and ends where it was.
  const walk = page.getByRole('img', { name: /^A drawing of/ });
  await expect(walk).toBeVisible();
  const stretches = walk.locator('path');
  const all = await stretches.count();
  expect(all).toBe(90);
  const finished = await walk.innerHTML();
  await page.getByRole('button', { name: 'Play the walk' }).click();
  await expect.poll(() => stretches.count()).toBeLessThan(all);
  await page.getByRole('button', { name: 'Pause the walk' }).click();
  const paused = await walk.innerHTML();
  await page.waitForTimeout(300);
  expect(await walk.innerHTML()).toBe(paused);
  await page.getByRole('button', { name: 'Play the walk' }).click();
  await expect(stretches).toHaveCount(all, { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Play the walk' })).toBeVisible();
  expect(await walk.innerHTML()).toBe(finished);
  await expect(page.getByText(/Each time your number of solves doubles, you get about/)).toBeVisible();
  await expect(page.getByText(/Half your digits are in by about/)).toBeVisible();
  await expect(page.getByText(/The doubled 1s and 5s take you \d+% longer than the rest/)).toBeVisible();
  await expect(page.getByRole('img', { name: /^The board, shaded/ })).toBeVisible();

  // More time, better odds.
  const slider = page.getByLabel('Time to beat');
  const odds = async () => Number(/: (?:under |over )?(\d+)%/.exec((await slider.getAttribute('aria-valuetext')) ?? '')?.[1]);
  const low = await odds();
  await slider.focus();
  await page.keyboard.press('End');
  expect(await odds()).toBeGreaterThan(low);
  expect(await sideways(page)).toBe(0);
  await context.close();
});
