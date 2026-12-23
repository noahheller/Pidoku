import { expect, test, type Page } from '@playwright/test';
import { api, cell, dailies, enter, fill, makeSupporter, newPlayer, openDaily, solveViaApi } from './support.ts';

test("after a solve, anyone sees what the puzzle needed and where they got stuck; the comparison is for supporters", async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const { page, context } = await newPlayer(browser);

  await openDaily(page, 'Daily Easy');
  await fill(page, easy);
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How it breaks down' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Techniques it needed' }).getByRole('listitem').first()).toBeVisible();
  // Their own solve, from this browser's record of it: one line. Filled in at speed, they never got stuck.
  await expect(page.getByTestId('your-solve-line')).toContainText('You never got stuck');
  await expect(page.getByText('Supporters can set their own solve against the solver')).toBeVisible();
  await expect(page.getByRole('link', { name: /Step through the solve|Compare with the solver/ })).toHaveCount(0);

  await page.goto(`/p/${easy.shareCode}/breakdown`);
  await expect(page.getByRole('heading', { name: "Your solve and the solver's, for supporters" })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Techniques it needed' })).toBeVisible();
  await expect(page.getByText('You never got stuck')).toBeVisible();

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
  await expect(page.getByTestId('your-solve-line')).toBeVisible();
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  await expect(page.getByRole('tab', { name: 'Your solve' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Your solve as this device recorded it.')).toBeVisible();
  await expect(page.getByText(`${filled.length} digits in`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where you got stuck' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What it needed' })).toBeVisible();

  // The replay, opened on demand: from the first move to the solved board.
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+|^Solved/ });
  await expect(replay).toHaveCount(0);
  await page.getByRole('button', { name: 'Watch your solve' }).click();
  await expect(replay).toContainText(`Move 1 of ${filled.length}`);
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
  await expect(other.page.getByText('Your notes stay on the device you solved on')).toBeVisible();
  await expect(other.page.getByText(`${filled.length} digits in`)).toBeVisible();

  await other.context.close();
  await context.close();
});

test('playing the replay leaves the page where the player scrolled it, so they can pause', async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;
  // A laptop: too short for the board and the replay's controls to fit below its heading.
  if ((page.viewportSize()?.width ?? 0) > 600) await page.setViewportSize({ width: 1366, height: 650 });

  await openDaily(page, 'Daily Easy');
  await fill(page, easy);
  await page.getByRole('link', { name: 'Compare with the solver' }).click();
  await page.getByRole('button', { name: 'Watch your solve' }).click();
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+|^Solved/ });
  const play = page.getByRole('button', { name: 'Play the replay' });
  const pause = page.getByRole('button', { name: 'Pause the replay' });

  // The controls in the middle of the screen, as someone about to press Play has them.
  await play.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  await play.click();
  const scrolled = await page.evaluate(() => window.scrollY);
  // Each move goes into the address, which must not scroll back up to the top of the replay.
  for (const move of [2, 3, 4]) {
    await expect(replay).toContainText(`Move ${move} of`);
    await expect(page).toHaveURL(new RegExp(`move=${move}\\b`));
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThan(40);
  }
  await expect(pause).toBeInViewport();
  await pause.click();
  await expect(play).toBeVisible();

  // Opened again at that address, it still goes straight to the replay.
  await page.reload();
  await expect(replay).toContainText(/^Move [4-9] of/);
  await expect(replay).toBeInViewport();

  await context.close();
});

test('a supporter who got stuck before some digits can try those positions and see a way on', async ({ browser, request }) => {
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
  // Five seconds a digit, so none are written in a quick run (found together), and a minute before three.
  for (const { cell, digit } of route) {
    await page.clock.fastForward(long.has(cell) ? '01:00' : '00:05');
    await enter(page, cell!, digit!);
  }
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  // Anyone gets the count; three minutes stand out.
  await expect(page.getByTestId('your-solve-line')).toContainText(/^Stuck 3 times/);
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  const tips = page.getByRole('list', { name: 'Where you got stuck' }).locator(':scope > li');
  await expect(tips).toHaveCount(3);
  await expect(tips.first()).toContainText(/^Stuck 1:0\d before your \d in row \d, column \d, then you found it\./);
  // The way on stays hidden until asked for, so the player can look first.
  await expect(tips.first()).not.toContainText('Look out for');
  await tips.first().getByRole('button', { name: 'Show a way on' }).click();
  await expect(tips.first()).toContainText(/It was the easiest move on the board: |A way on then: /);
  await expect(tips.first()).toContainText('Look out for');

  // The player's word wins: a moment they say they weren't stuck at goes, until they put it back.
  await tips.nth(2).getByRole('button', { name: "I wasn't stuck" }).click();
  await expect(tips).toHaveCount(2);
  await expect(page.getByText("1 moment you said you weren't stuck at isn't counted.")).toBeVisible();
  await page.reload();
  await expect(tips).toHaveCount(2);
  await page.getByRole('button', { name: 'Put it back' }).click();
  await expect(tips).toHaveCount(3);
  await tips.first().getByRole('button', { name: 'Show a way on' }).click();

  // Show: the replay opens at that moment, with the move that was open marked and explained.
  await tips.first().getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByText(/^Look out for this: /)).toBeVisible();
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+|^Solved/ });
  await expect(replay).toContainText('Tip: ');

  // A move with no long think before it: the player kept moving.
  await page.getByLabel('Replay position').fill('0');
  await expect(replay).toContainText('Move 1 of');
  await expect(replay).toContainText('Kept moving');

  // Try it: the board from that moment, graded here, with the move to learn from when given up on.
  await tips.first().getByRole('button', { name: 'Try it' }).click();
  await expect(tips.first().getByRole('grid')).toBeVisible();
  await tips.first().getByRole('button', { name: 'Show me' }).click();
  await expect(tips.first().getByText(/^Here's the /)).toBeVisible();
  await tips.first().getByRole('button', { name: 'Close' }).click();
  await expect(tips.first().getByRole('grid')).toHaveCount(0);

  await context.close();
});

test("a supporter's other devices know when they filled in notes and where they weren't stuck, and any of them can put it back", async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;
  await page.clock.install();

  await openDaily(page, 'Daily Easy');
  // A note in most of the empty cells, five seconds each: minutes before the first digit, and not being stuck.
  const empties = easy.givens.flatMap((v, i) => (v === 0 ? [i] : []));
  await page.getByRole('button', { name: 'Notes off' }).click();
  for (const i of empties.slice(0, Math.ceil(empties.length * 0.6))) {
    await page.clock.fastForward('00:05');
    await cell(page, i).click();
    await page.getByRole('button', { name: new RegExp(`^Note ${easy.solution[i]},`) }).click();
  }
  await page.getByRole('button', { name: 'Notes on' }).click();
  // Then five seconds a digit, but for a minute before the tenth: that is.
  for (const [n, i] of empties.entries()) {
    await page.clock.fastForward(n === 9 ? '01:00' : '00:05');
    await enter(page, i, easy.solution[i]);
  }
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(page.getByTestId('your-solve-line')).toContainText(/^Stuck once/);
  await page.getByRole('link', { name: 'Compare with the solver' }).click();
  const stuckOn = (p: Page) => p.getByRole('list', { name: 'Where you got stuck' }).locator(':scope > li');
  const notes = /of it went on filling in notes across the board/;
  const marked = "1 moment you said you weren't stuck at isn't counted.";
  await expect(stuckOn(page)).toHaveCount(1);
  await expect(page.getByText(notes)).toBeVisible();

  // Another browser, same player, nothing recorded here: the account knows about the notes.
  const { page: there, context: elsewhere } = await newPlayer(browser, { uid: player.uid });
  await there.goto(`/p/${easy.shareCode}/breakdown`);
  await expect(there.getByText('Your solve as your account kept it.')).toBeVisible();
  await expect(there.getByText(notes)).toBeVisible();
  await expect(stuckOn(there)).toHaveCount(1);
  await expect(there.getByText("We don't know when you filled in notes")).toHaveCount(0);

  // Marked where they solved it: it's the account's, with no need to open the page again.
  const kept = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/breakdown'));
  await stuckOn(page).first().getByRole('button', { name: "I wasn't stuck" }).click();
  expect((await kept).ok()).toBe(true);
  // Still so after a look at the other tab.
  await page.getByRole('tab', { name: "Solver's route" }).click();
  await page.getByRole('tab', { name: 'Your solve' }).click();
  await expect(page.getByText(marked)).toBeVisible();
  await there.reload();
  await expect(there.getByText(marked)).toBeVisible();
  await expect(stuckOn(there)).toHaveCount(0);

  // Put back from the other browser: the moment is there again, and stays so where it was marked.
  await there.getByRole('button', { name: 'Put it back' }).click();
  await expect(stuckOn(there)).toHaveCount(1);
  await expect(there.getByText(marked)).toHaveCount(0);
  await page.reload();
  await expect(stuckOn(page)).toHaveCount(1);
  await expect(page.getByText(marked)).toHaveCount(0);

  await elsewhere.close();
  await context.close();
});

test('a supporter sees why a digit was wrong, where a hint got them going, and how the solver got each digit', async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;

  await openDaily(page, 'Daily Easy');
  // A hint all the way to its answer, which the player writes in.
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Hint', exact: true }).click();
  // The last step comes from the server: the cell isn't marked until it's here.
  await expect(page.getByRole('gridcell', { name: /fill this cell/ })).toHaveCount(1);
  const hinted = await page.getByRole('gridcell').evaluateAll((cells) => cells.findIndex((c) => /fill this cell/.test(c.getAttribute('aria-label') ?? '')));
  await enter(page, hinted, easy.solution[hinted]);
  // A slip: a digit the cell's row already has (one of those pi has just once), then erased.
  const slipCell = easy.givens.findIndex((v, i) => v === 0 && i !== hinted && rowDigit(easy.givens, i) !== null);
  const slipDigit = rowDigit(easy.givens, slipCell)!;
  await enter(page, slipCell, slipDigit);
  await page.getByRole('button', { name: 'Erase', exact: true }).click();
  await fill(page, easy);
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  // The hint is a place they got stuck.
  await expect(page.getByRole('list', { name: 'Where you got stuck' })).toContainText('3 hint steps got you going.');
  const wrong = page.getByRole('list', { name: 'Wrong digits' }).getByRole('listitem');
  await expect(wrong).toHaveCount(1);
  await expect(wrong.first()).toContainText(`Row ${Math.floor(slipCell / 9) + 1} already had its ${slipDigit}: a slip.`);

  // The replay: Next moment from the start goes to the wrong digit, which shows red once it's in.
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+|^Solved/ });
  await page.getByRole('button', { name: 'Watch your solve' }).click();
  await page.getByRole('button', { name: /^Next moment/ }).click();
  await expect(replay).toContainText('Move 2 of');
  await expect(replay).toContainText('Wrong digit');
  await expect(page.getByRole('gridcell', { name: /incorrect/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(replay).toContainText('Move 3 of');
  await expect(page.getByRole('gridcell', { name: /incorrect/ })).toHaveCount(1);
  // Back to the list it came from, after a Show.
  await wrong.first().getByRole('button', { name: 'Show' }).click();
  await expect(replay).toContainText('Move 2 of');
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(page.getByRole('button', { name: 'Back to the list' })).toHaveCount(0);

  // From one of the player's digits to the solver's step that placed it, and back.
  await page.getByLabel('Replay position').fill('3');
  await expect(replay).toContainText('Move 4 of');
  await page.getByRole('button', { name: 'How the solver got this' }).click();
  await expect(page.getByRole('tab', { name: "Solver's route" })).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/tab=solver.*step=\d+|step=\d+.*tab=solver/);
  await expect(page.getByRole('heading', { level: 2, name: /^Step \d+ of \d+/ })).toBeVisible();
  await page.getByRole('button', { name: 'Back to your solve' }).click();
  await expect(page.getByRole('tab', { name: 'Your solve' })).toHaveAttribute('aria-selected', 'true');
  await expect(replay).toContainText('Move 4 of');

  // The address keeps the tab.
  await page.goto(`/p/${easy.shareCode}/breakdown?tab=solver`);
  await expect(page.getByRole('tab', { name: "Solver's route" })).toHaveAttribute('aria-selected', 'true');

  await context.close();
});

test('a supporter who took a hint, or wrote a wrong digit after a long think, can find a way on from those boards themselves', async ({ browser, request }) => {
  const { easy } = await dailies(request);
  const player = await newPlayer(browser);
  await makeSupporter(request, player);
  const { page, context } = player;
  await page.clock.install();

  await openDaily(page, 'Daily Easy');
  // A minute, then a hint all the way to its answer.
  await page.clock.fastForward('01:00');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Hint', exact: true }).click();
  // The last step comes from the server: the cell isn't marked until it's here.
  await expect(page.getByRole('gridcell', { name: /fill this cell/ })).toHaveCount(1);
  const hinted = await page.getByRole('gridcell').evaluateAll((cells) => cells.findIndex((c) => /fill this cell/.test(c.getAttribute('aria-label') ?? '')));
  await enter(page, hinted, easy.solution[hinted]);
  // Two minutes, then a wrong digit the board still allows, put right with the rest, five seconds a digit.
  const values = easy.givens.map((v, i) => (i === hinted ? easy.solution[i] : v));
  const [wrongCell, wrongDigit] = allowedButWrong(values, easy.solution);
  await page.clock.fastForward('02:00');
  await enter(page, wrongCell, wrongDigit);
  await page.getByRole('button', { name: 'Erase', exact: true }).click();
  for (const i of values.flatMap((v, i) => (v === 0 ? [i] : []))) {
    await page.clock.fastForward('00:05');
    await enter(page, i, easy.solution[i]);
  }
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await page.getByRole('link', { name: 'Compare with the solver' }).click();

  // The longest first: the wrong digit's, then the hint's.
  const stuck = page.getByRole('list', { name: 'Where you got stuck' }).locator(':scope > li');
  await expect(stuck).toHaveCount(2);
  await expect(stuck.nth(0)).toContainText(/^Stuck 2:0\d before a \d in row \d, column \d: not its digit, though the board still allowed it \(a guess, or a misread\)\./);
  await expect(stuck.nth(1)).toContainText(/^Stuck 1:0\d before your \d in row \d, column \d: 3 hint steps got you going\./);

  // Each board can be solved: the wrong digit's with any single open then, the hint's with its digit.
  const tryIt = async (item: typeof stuck, index: number, digit: number) => {
    await item.getByRole('gridcell').nth(index).click();
    await item.getByRole('button', { name: new RegExp(`^Enter ${digit},`) }).click();
  };
  await stuck.nth(0).getByRole('button', { name: 'Try it' }).click();
  await expect(stuck.nth(0)).toContainText(`Your board just before that ${wrongDigit} went in`);
  // The wrong digit is no more the answer now than it was then.
  await tryIt(stuck.nth(0), wrongCell, wrongDigit);
  await expect(stuck.nth(0).getByRole('alert')).toBeVisible();
  const [openCell, openDigit] = singleOn(values);
  await tryIt(stuck.nth(0), openCell, openDigit);
  await expect(stuck.nth(0).getByText(/^That's the /)).toBeVisible();

  await stuck.nth(1).getByRole('button', { name: 'Try it' }).click();
  await expect(stuck.nth(1)).toContainText("Your board from before the hint. Now it's your turn: find a digit a single places.");
  await tryIt(stuck.nth(1), hinted, easy.solution[hinted]);
  await expect(stuck.nth(1).getByText(/^That's the /)).toBeVisible();
  await stuck.nth(1).getByRole('button', { name: 'Close' }).click();

  // In the replay, the tip says how the moment ended.
  await stuck.nth(1).getByRole('button', { name: 'Show', exact: true }).click();
  const replay = page.getByRole('heading', { level: 2, name: /^Move \d+ of \d+/ });
  await expect(replay).toContainText('Tip: ');
  await expect(replay).toContainText('After a hint');
  await expect(page.getByText(/, and 3 hint steps got you going\. A way on then/)).toBeVisible();

  // Another browser: from the account, which keeps no notes, the boards are there too.
  const other = await newPlayer(browser, { uid: player.uid });
  await other.page.goto(`/p/${easy.shareCode}/breakdown`);
  await expect(other.page.getByText('Your solve as your account kept it')).toBeVisible();
  await expect(other.page.getByRole('list', { name: 'Where you got stuck' }).getByRole('button', { name: 'Try it' })).toHaveCount(2);

  await other.context.close();
  await context.close();
});

/** The cells sharing each of a 9×9 board's rows, columns and boxes. */
const UNITS: readonly number[][] = Array.from({ length: 9 }, (_, u) => u).flatMap((u) => [
  Array.from({ length: 9 }, (_, k) => u * 9 + k),
  Array.from({ length: 9 }, (_, k) => k * 9 + u),
  Array.from({ length: 9 }, (_, k) => (Math.floor(u / 3) * 3 + Math.floor(k / 3)) * 9 + (u % 3) * 3 + (k % 3)),
]);
const DIGITS = [1, 2, 3, 4, 5, 6, 9];
/** How many more of a digit a unit takes: pi has two 1s and 5s, and one of the others. */
const left = (values: readonly number[], unit: readonly number[], digit: number) => (digit === 1 || digit === 5 ? 2 : 1) - unit.filter((i) => values[i] === digit).length;
const allowed = (values: readonly number[], cell: number, digit: number) => values[cell] === 0 && UNITS.every((unit) => !unit.includes(cell) || left(values, unit, digit) > 0);

/** An empty cell and a digit its row, column and box still allow, though it isn't the cell's. */
function allowedButWrong(values: readonly number[], solution: readonly number[]): [cell: number, digit: number] {
  for (let cell = 0; cell < 81; cell++) for (const digit of DIGITS) if (digit !== solution[cell] && allowed(values, cell, digit)) return [cell, digit];
  throw new Error('every empty cell is down to one digit');
}

/** A single: a digit with no more places in a unit than it still needs there. */
function singleOn(values: readonly number[]): [cell: number, digit: number] {
  for (const unit of UNITS) {
    for (const digit of DIGITS) {
      const places = unit.filter((cell) => allowed(values, cell, digit));
      if (places.length > 0 && places.length <= left(values, unit, digit)) return [places[0], digit];
    }
  }
  throw new Error('no single is open');
}

/** A digit pi has once (2, 3, 4, 6 or 9) that's already given in the cell's row; null if none is. */
function rowDigit(givens: readonly number[], cell: number): number | null {
  const row = Math.floor(cell / 9);
  return [2, 3, 4, 6, 9].find((d) => givens.slice(row * 9, row * 9 + 9).includes(d)) ?? null;
}
