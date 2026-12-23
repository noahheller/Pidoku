import { expect, test } from '@playwright/test';
import { dailies, enter, fill, makeSupporter, newPlayer, openDaily } from './support.ts';

test('supporter looks are locked without the badge, but high contrast is free', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await page.goto('/me/look');
  const html = page.locator('html');

  await page.getByRole('button', { name: 'Chalkboard (supporters only)' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Chalkboard is a thank-you for supporters' })).toBeVisible();
  // It points at how to support, on its own page.
  await page.getByRole('link', { name: 'How to support Pidoku' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Support Pidoku' })).toBeVisible();
  await page.goBack();
  await expect(html).not.toHaveAttribute('data-theme');

  await page.getByRole('button', { name: 'High contrast', exact: true }).click();
  await expect(html).toHaveAttribute('data-theme', 'high-contrast');
  await expect(page.getByRole('button', { name: 'High contrast', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await context.close();
});

test('a supporter picks a theme, ink and digits, and they stay after a reload', async ({ browser, request }) => {
  const player = await newPlayer(browser);
  const { page, context } = player;
  await page.goto('/me/support');
  await expect(page.getByRole('button', { name: 'Get my supporter code' })).toBeVisible();
  await makeSupporter(request, player);
  await page.goto('/me/look');
  await expect(page.getByText('Thanks for supporting Pidoku!')).toBeVisible();

  await page.getByRole('button', { name: 'Chalkboard', exact: true }).click();
  await page.getByRole('button', { name: 'Teal', exact: true }).click();
  await page.getByRole('button', { name: 'Mono', exact: true }).click();

  // Each digit preview keeps its own style, whatever the page uses.
  const sample = (name: string) => page.getByRole('button', { name, exact: true }).locator('[data-digits]');
  const font = (name: string) => sample(name).evaluate((el) => ({ family: getComputedStyle(el).fontFamily, variation: getComputedStyle(el).fontVariationSettings }));
  expect(await font('Handwritten')).toEqual({ family: expect.not.stringContaining('Pidoku Mono'), variation: '"CASL" 1' });
  expect(await font('Print')).toEqual({ family: expect.not.stringContaining('Pidoku Mono'), variation: '"CASL" 0' });
  expect((await font('Mono')).family).toContain('Pidoku Mono');

  const html = page.locator('html');
  const expectLooks = async () => {
    await expect(html).toHaveAttribute('data-theme', 'chalkboard');
    await expect(html).toHaveAttribute('data-digits', 'mono');
    await expect(html).toHaveAttribute('style', /--ink: light-dark\(#0b7285, #66d9e8\)/);
  };
  await expectLooks();
  await page.goto('/');
  await expectLooks();
  await page.reload();
  await expectLooks();

  await context.close();
});

test("a supporter's celebration plays on a solve, then the result shows", async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  const { page, context } = player;
  await page.goto('/me/support');
  await expect(page.getByRole('button', { name: 'Get my supporter code' })).toBeVisible();
  await makeSupporter(request, player);
  await page.goto('/me/look');
  await expect(page.getByText('Thanks for supporting Pidoku!')).toBeVisible();
  await page.getByRole('button', { name: 'π cascade', exact: true }).click();

  await openDaily(page, 'Daily Easy');
  const empties = await fill(page, easy, easy.givens.filter((v) => v === 0).length - 1);
  const last = easy.givens.findIndex((v, i) => v === 0 && !empties.includes(i));
  await enter(page, last, easy.solution[last]);

  await expect(page.getByTestId('celebration')).toBeVisible();
  // The result waits for the celebration, which goes by itself.
  await expect(page.getByRole('heading', { name: 'Solved!' })).toHaveCount(0);
  await expect(page.getByTestId('celebration')).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();

  await context.close();
});

test('reduced motion skips the celebration', async ({ browser, request }) => {
  const { medium } = await dailies(request);
  const player = await newPlayer(browser);
  const { page, context } = player;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/me/support');
  await expect(page.getByRole('button', { name: 'Get my supporter code' })).toBeVisible();
  await makeSupporter(request, player);
  await page.goto('/me/look');
  await expect(page.getByText('Thanks for supporting Pidoku!')).toBeVisible();
  await page.getByRole('button', { name: 'Pie burst', exact: true }).click();

  await openDaily(page, 'Daily Medium');
  await fill(page, medium);
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(page.getByTestId('celebration')).toBeHidden();

  await context.close();
});

test('picking Light or Dark looks just like a device set to it', async ({ browser }) => {
  // daisyUI's stock light theme once won over ours when Light was picked.
  const { page, context } = await newPlayer(browser);
  const colours = () =>
    page.locator('html').evaluate((el) => ['primary', 'secondary', 'error', 'success', 'warning', 'base-100', 'base-content'].map((name) => getComputedStyle(el).getPropertyValue(`--color-${name}`)));
  await page.goto('/me/look');
  for (const [name, other] of [
    ['Light', 'dark'],
    ['Dark', 'light'],
  ] as const) {
    await page.getByRole('button', { name: 'System', exact: true }).click();
    await page.emulateMedia({ colorScheme: name === 'Light' ? 'light' : 'dark' });
    const device = await colours();
    // Picked on a device set the other way, so only the pick can give these colours.
    await page.emulateMedia({ colorScheme: other });
    expect(await colours()).not.toEqual(device);
    await page.getByRole('button', { name, exact: true }).click();
    expect(await colours()).toEqual(device);
  }
  await context.close();
});
