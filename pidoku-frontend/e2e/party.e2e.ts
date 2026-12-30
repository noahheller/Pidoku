import { expect, test, type Page } from '@playwright/test';
import { api, enter, fill, newPlayer, type ApiPuzzle, type Player } from './support.ts';

const name = (p: Pick<Player, 'uid'>, first: string) => `${first} ${p.uid.slice(-6)}`;

/**
 * The host opens a lobby for one easy puzzle and the guest joins it, by its link or by typing its
 * code under Party, and the host starts it. Returns its code.
 */
async function openParty(host: Player, guest: Player, mode: 'Race' | 'Co-op', joinBy: 'link' | 'code' = 'link', shareNotes = false): Promise<string> {
  await host.page.goto('/');
  await host.page.getByRole('link', { name: 'Party' }).click();
  await expect(host.page.getByRole('heading', { name: 'Host a party' })).toBeVisible();
  await host.page.getByRole('radio', { name: new RegExp(`^${mode}`) }).check();
  if (shareNotes) await host.page.getByRole('checkbox', { name: /Share notes/ }).check();
  await host.page.getByLabel('Puzzle 1 difficulty').selectOption('easy');
  await host.page.getByRole('button', { name: 'Open the lobby' }).click();
  await expect(host.page).toHaveURL(/\/r\/[A-Z0-9]+$/);
  const url = (await host.page.getByLabel('Party link').textContent())!.trim();
  const code = url.split('/').at(-1)!;

  if (joinBy === 'link') {
    await guest.page.goto(`/r/${code}`);
    await guest.page.getByRole('button', { name: 'Join the party' }).click();
  } else {
    // The code as someone might type it from hearing it read out.
    await expect(host.page.getByLabel('Party code')).toHaveText(code);
    await guest.page.goto('/party');
    await guest.page.getByRole('textbox', { name: /host's code/ }).fill(`${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`);
    await guest.page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.page).toHaveURL(new RegExp(`/r/${code}$`));
  }
  await expect(guest.page.getByText('Waiting for the host to start')).toBeVisible();

  // The host sees them arrive, and starts.
  const players = host.page.getByRole('list', { name: 'Players' });
  await expect(players).toContainText(name(guest, 'Guest'));
  await host.page.getByRole('button', { name: 'Start' }).click();
  return code;
}

async function boardShows(page: Page) {
  // After the countdown.
  await expect(page.getByRole('grid', { name: 'Pidoku board' })).toBeVisible({ timeout: 15_000 });
}

test('a party race: everyone starts together, sees the others’ progress, and gets the results', async ({ browser, request }) => {
  const host = await newPlayer(browser, { google: true });
  const guest = await newPlayer(browser);
  await api(request, host, 'PATCH', '/api/players/me', { displayName: name(host, 'Host') });
  await api(request, guest, 'PATCH', '/api/players/me', { displayName: name(guest, 'Guest') });

  const code = await openParty(host, guest, 'Race');
  await expect(host.page.getByRole('timer')).toBeVisible();
  await boardShows(host.page);
  await boardShows(guest.page);

  // The guest solves it (their puzzle, solution included, is the one the API gives them).
  const { puzzle } = await api<{ puzzle: ApiPuzzle }>(request, guest, 'GET', `/api/parties/${code}/puzzles/1`);
  await fill(guest.page, puzzle);
  await expect(guest.page.getByText(/You finished in/)).toBeVisible();

  // The host sees them finish first, then gives up.
  await expect(host.page.getByRole('progressbar', { name: `${name(guest, 'Guest')}: 1st` })).toBeVisible();
  host.page.once('dialog', (dialog) => void dialog.accept());
  await host.page.getByRole('button', { name: 'Give up' }).click();

  // The race is over for both: the guest won, the host left.
  for (const page of [host.page, guest.page]) {
    await expect(page.getByRole('heading', { name: 'Race results' })).toBeVisible();
    const order = page.getByRole('list', { name: 'Finishing order' }).getByRole('listitem');
    await expect(order.first()).toContainText(name(guest, 'Guest'));
    await expect(order.nth(1)).toContainText('Did not finish · left');
    // The puzzle can be shared now.
    await expect(page.getByRole('link', { name: new RegExp(`Easy · ${puzzle.shareCode ?? '[A-Z0-9]+'}`) })).toBeVisible();
  }

  // The guest's solve is theirs on the puzzle too: from Recent it opens on its result, not afresh.
  await guest.page.goto('/');
  const recent = guest.page.getByRole('region', { name: 'Recent' });
  await expect(recent.getByRole('button').first()).toContainText('Solved');
  await recent.getByRole('button').first().click();
  await expect(guest.page.getByRole('heading', { name: 'Solved!' })).toBeVisible();

  await host.context.close();
  await guest.context.close();
});

test('a co-op party: everyone fills the same board, and solves it together', async ({ browser, request }) => {
  const host = await newPlayer(browser, { google: true });
  const guest = await newPlayer(browser);
  await api(request, host, 'PATCH', '/api/players/me', { displayName: name(host, 'Host') });
  await api(request, guest, 'PATCH', '/api/players/me', { displayName: name(guest, 'Guest') });

  const code = await openParty(host, guest, 'Co-op');
  await boardShows(host.page);
  await boardShows(guest.page);
  const { puzzle } = await api<{ puzzle: ApiPuzzle }>(request, guest, 'GET', `/api/parties/${code}/boards/1`);
  const empties = puzzle.givens.flatMap((v, i) => (v === 0 ? [i] : []));
  const [first, ...rest] = empties;

  // A digit the guest places shows up on the host's board.
  await enter(guest.page, first, puzzle.solution[first]);
  await expect(host.page.getByRole('gridcell').nth(first)).toContainText(String(puzzle.solution[first]));

  // They split the rest, and finish it between them.
  const half = Math.floor(rest.length / 2);
  for (const i of rest.slice(0, half)) await enter(guest.page, i, puzzle.solution[i]);
  for (const i of rest.slice(half)) await enter(host.page, i, puzzle.solution[i]);

  for (const page of [host.page, guest.page]) {
    await expect(page.getByRole('heading', { name: 'Solved together' })).toBeVisible();
    const team = page.getByRole('list', { name: 'Who placed what' });
    await expect(team).toContainText(`${half + 1} digit`);
    await expect(team).toContainText(`${rest.length - half} digit`);
  }

  await host.context.close();
  await guest.context.close();
});

test('a rematch: the host plays again, the others are brought along, and the host can change it first', async ({ browser, request }) => {
  const host = await newPlayer(browser, { google: true });
  const guest = await newPlayer(browser);
  await api(request, host, 'PATCH', '/api/players/me', { displayName: name(host, 'Host') });
  await api(request, guest, 'PATCH', '/api/players/me', { displayName: name(guest, 'Guest') });

  const code = await openParty(host, guest, 'Race', 'code');
  await boardShows(guest.page);
  const { puzzle } = await api<{ puzzle: ApiPuzzle }>(request, guest, 'GET', `/api/parties/${code}/puzzles/1`);
  await fill(guest.page, puzzle);
  await boardShows(host.page);
  host.page.once('dialog', (dialog) => void dialog.accept());
  await host.page.getByRole('button', { name: 'Give up' }).click();
  await expect(guest.page.getByRole('heading', { name: 'Race results' })).toBeVisible();
  await expect(guest.page.getByText('If the host starts a rematch')).toBeVisible();

  // The host plays again: a new lobby, which the guest is taken into, joined.
  await host.page.getByRole('button', { name: 'Play again' }).click();
  await expect(host.page).not.toHaveURL(new RegExp(`/r/${code}$`));
  const rematch = new URL(host.page.url()).pathname.split('/').at(-1)!;
  await expect(guest.page).toHaveURL(new RegExp(`/r/${rematch}$`), { timeout: 15_000 });
  await expect(guest.page.getByText('Waiting for the host to start')).toBeVisible();
  await expect(host.page.getByRole('list', { name: 'Players' })).toContainText(name(guest, 'Guest'));

  // The host makes it two puzzles before starting; the guest sees it.
  await host.page.getByRole('button', { name: 'Change' }).click();
  await host.page.getByRole('button', { name: 'Add a puzzle' }).click();
  await host.page.getByLabel('Puzzle 2 difficulty').selectOption('medium');
  await host.page.getByRole('button', { name: 'Save' }).click();
  await expect(host.page.getByText('2 puzzles: Easy and Medium')).toBeVisible();
  await expect(guest.page.getByText('2 puzzles: Easy and Medium')).toBeVisible();

  // Back on the old results, it's still there, and points at the rematch.
  await guest.page.goBack();
  await expect(guest.page.getByRole('heading', { name: 'Race results' })).toBeVisible();
  await expect(guest.page.getByRole('link', { name: 'Join the rematch' })).toBeVisible();

  await host.context.close();
  await guest.context.close();
});

test('co-op with shared notes: one player’s notes show up for the other', async ({ browser, request }) => {
  const host = await newPlayer(browser, { google: true });
  const guest = await newPlayer(browser);
  await api(request, host, 'PATCH', '/api/players/me', { displayName: name(host, 'Host') });
  await api(request, guest, 'PATCH', '/api/players/me', { displayName: name(guest, 'Guest') });

  const code = await openParty(host, guest, 'Co-op', 'link', true);
  await boardShows(host.page);
  await boardShows(guest.page);
  await expect(guest.page.getByText('Notes are shared')).toBeVisible();
  const { puzzle } = await api<{ puzzle: ApiPuzzle }>(request, guest, 'GET', `/api/parties/${code}/boards/1`);
  const [first, second] = puzzle.givens.flatMap((v, i) => (v === 0 ? [i] : []));
  const hostCell = host.page.getByRole('gridcell').nth(first);

  // In notes mode the pad pencils digits in ("Note 2").
  const note = async (page: Page, index: number, digit: number) => {
    await page.getByRole('gridcell').nth(index).click();
    await page.getByRole('button', { name: new RegExp(`^Note ${digit},`) }).click();
  };

  // The guest pencils 2 and 4 into a cell; the host sees them.
  await guest.page.getByRole('button', { name: /^Notes off/ }).click();
  await note(guest.page, first, 2);
  await note(guest.page, first, 4);
  await expect(hostCell).toHaveText('24');

  // The host takes the 2 out; the guest sees that.
  await host.page.getByRole('button', { name: /^Notes off/ }).click();
  await note(host.page, first, 2);
  await expect(guest.page.getByRole('gridcell').nth(first)).toHaveText('4');

  // A digit placed clears the cell's notes for everyone.
  await guest.page.getByRole('button', { name: /^Notes on/ }).click();
  await enter(guest.page, first, puzzle.solution[first]);
  await expect(hostCell).toHaveText(String(puzzle.solution[first]));

  // Notes are kept on the server: the host's are there after the guest reloads.
  await note(host.page, second, 3);
  await expect(guest.page.getByRole('gridcell').nth(second)).toHaveText('3');
  await guest.page.reload();
  await expect(guest.page.getByRole('gridcell').nth(second)).toHaveText('3', { timeout: 15_000 });

  await host.context.close();
  await guest.context.close();
});
