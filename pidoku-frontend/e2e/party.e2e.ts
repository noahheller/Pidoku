import { expect, test, type Page } from '@playwright/test';
import { api, enter, fill, newPlayer, type ApiPuzzle, type Player } from './support.ts';

const name = (p: Pick<Player, 'uid'>, first: string) => `${first} ${p.uid.slice(-6)}`;

/** The host opens a lobby for one easy puzzle and the guest joins it by its link. Returns its code. */
async function openParty(host: Player, guest: Player, mode: 'Race' | 'Co-op'): Promise<string> {
  await host.page.goto('/');
  await host.page.getByRole('link', { name: 'Party' }).click();
  await expect(host.page.getByRole('heading', { name: 'Host a party' })).toBeVisible();
  await host.page.getByRole('radio', { name: new RegExp(`^${mode}`) }).check();
  await host.page.getByLabel('Puzzle 1 difficulty').selectOption('easy');
  await host.page.getByRole('button', { name: 'Open the lobby' }).click();
  await expect(host.page).toHaveURL(/\/r\/[A-Z0-9]+$/);
  const url = (await host.page.getByLabel('Party link').textContent())!.trim();
  const code = url.split('/').at(-1)!;

  await guest.page.goto(`/r/${code}`);
  await guest.page.getByRole('button', { name: 'Join the party' }).click();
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
    await expect(order.nth(1)).toContainText('Left');
    // The puzzle can be shared now.
    await expect(page.getByRole('link', { name: new RegExp(`Easy · ${puzzle.shareCode ?? '[A-Z0-9]+'}`) })).toBeVisible();
  }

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
