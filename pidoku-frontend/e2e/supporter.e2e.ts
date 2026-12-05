import { expect, test } from '@playwright/test';
import { newPlayer } from './support.ts';

test('Tip on Ko-fi waits until the player has copied their supporter code', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await page.goto('/me/support');
  const tip = page.getByRole('link', { name: 'Tip on Ko-fi' });
  const popups: string[] = [];
  context.on('page', (p) => popups.push(p.url()));

  // No code yet: Ko-fi doesn't open, and the player is told what's missing.
  await tip.click();
  await expect(page.getByRole('alert')).toContainText('Get your supporter code and copy it first');
  await expect(page.getByRole('button', { name: 'Get my supporter code' })).toBeFocused();

  // A code, but not copied: still not.
  await page.getByRole('button', { name: 'Get my supporter code' }).click();
  await expect(page.getByRole('button', { name: 'Copy code' })).toBeVisible();
  await tip.click();
  await expect(page.getByRole('alert')).toContainText('Copy your code first');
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
