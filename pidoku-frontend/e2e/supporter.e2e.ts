import { expect, test } from '@playwright/test';
import { api, befriend, dailies, makeSupporter, newPlayer, solveViaApi, today } from './support.ts';

test('Tip on Ko-fi waits until the player has copied their supporter code', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await page.goto('/me/support');
  const tip = page.getByRole('link', { name: 'Tip on Ko-fi' });
  const popups: string[] = [];
  context.on('page', (p) => popups.push(p.url()));

  // No code yet: Ko-fi doesn't open, and the player is told what's missing.
  await tip.click();
  await expect(page.getByRole('alert')).toContainText('Get your code and copy it before you go');
  await expect(page.getByRole('button', { name: 'Get my supporter code' })).toBeFocused();

  // A code, but not copied: still not.
  await page.getByRole('button', { name: 'Get my supporter code' }).click();
  await expect(page.getByRole('button', { name: 'Copy code' })).toBeVisible();
  await tip.click();
  await expect(page.getByRole('alert')).toContainText('Copy your code before you go');
  await expect(page.getByRole('button', { name: 'Copy code' })).toBeFocused();
  expect(popups).toEqual([]);

  // Copied: Ko-fi opens.
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await context.route('https://ko-fi.com/**', (route) => route.fulfill({ body: 'Ko-fi' }));
  const popup = context.waitForEvent('page');
  await tip.click();
  expect((await popup).url()).toContain('ko-fi.com');

  await context.close();
});

test('a leaderboard shows every supporter’s badge, shortening only names that are too long', async ({ browser, request }) => {
  const { hard } = await dailies(request);
  const [maya, long, unbroken] = await Promise.all(
    ['Maya', 'Bartholomew Featherstonehaugh Cavendish', 'W'.repeat(40)].map(async (displayName) => {
      const player = await newPlayer(browser, { google: true });
      await api(request, player, 'PATCH', '/api/players/me', { displayName });
      await makeSupporter(request, player);
      await solveViaApi(request, player, hard);
      return player;
    }),
  );
  await befriend(request, long, maya);
  await befriend(request, long, unbroken);

  // Friends only, so the other tests' solves aren't in the way.
  const { page } = long;
  await page.goto(`/leaderboard/${today()}?difficulty=hard`);
  await page.getByRole('tab', { name: 'Friends' }).click();
  const rows = page.getByRole('list', { name: /^Friends/ }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    await row.scrollIntoViewIfNeeded();
    // Unlike toBeVisible, this fails for a badge that's cut off.
    await expect(row.getByTitle('Supports Pidoku on Ko-fi')).toBeInViewport({ ratio: 1 });
  }
  // A label that doesn't fit is hidden whole, not cut through.
  const cutThrough = await rows.locator('.badge').evaluateAll((labels) =>
    labels.filter((label) => {
      const line = label.parentElement!.getBoundingClientRect();
      const { top, bottom, right } = label.getBoundingClientRect();
      return top < line.bottom && (bottom > line.bottom || right > line.right);
    }).map((label) => label.textContent),
  );
  expect(cutThrough).toEqual([]);
  const shortName = page.getByRole('button', { name: 'Maya: profile and friend request' });
  expect(await shortName.evaluate((e) => e.scrollWidth <= e.clientWidth), 'Maya is shown whole').toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'nothing sticks out of the page').toBe(0);

  for (const p of [maya, long, unbroken]) await p.context.close();
});
