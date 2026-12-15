import { expect, test } from '@playwright/test';
import { api, befriend, dailies, newPlayer, solveViaApi, today } from './support.ts';

test('a friend request sent by code, once accepted, shows on the home card and the Friends leaderboard', async ({ browser, request }) => {
  const { hard } = await dailies(request);
  const alice = await newPlayer(browser, { google: true });
  const bob = await newPlayer(browser, { google: true });
  const aliceName = `Alice ${alice.uid.slice(-6)}`;
  const bobName = `Bob ${bob.uid.slice(-6)}`;

  // Both have names, and Bob has solved today's hard daily (set up through the API).
  await api(request, alice, 'PATCH', '/api/players/me', { displayName: aliceName });
  const { friendCode } = await api<{ friendCode: string }>(request, bob, 'PATCH', '/api/players/me', { displayName: bobName });
  await solveViaApi(request, bob, hard);

  // Alice sends him a request by his code: he isn't her friend until he accepts.
  await alice.page.goto('/friends');
  await alice.page.getByLabel('Add a friend by code').fill(friendCode);
  await alice.page.getByRole('button', { name: 'Send request' }).click();
  await expect(alice.page.getByRole('status').filter({ hasText: `You'll be friends once ${bobName} accepts` })).toBeVisible();
  await expect(alice.page.getByRole('list', { name: 'Requests you sent' })).toContainText(bobName);

  // Bob sees it waiting (a badge on the home screen too, once this browser has signed in), and accepts.
  await bob.page.goto('/me');
  await expect(bob.page.getByRole('link', { name: /Your profile/ })).toBeVisible();
  await bob.page.goto('/');
  await expect(bob.page.getByRole('link', { name: 'Friends, 1 request waiting' })).toBeVisible();
  await bob.page.goto('/friends');
  const requests = bob.page.getByRole('list', { name: 'Friend requests' });
  await expect(requests).toContainText(aliceName);
  await requests.getByRole('button', { name: 'Accept' }).click();
  await expect(bob.page.getByRole('list', { name: 'Your friends' })).toContainText(aliceName);

  // Her home screen's hard card says a friend solved it.
  await alice.page.goto('/');
  await expect(alice.page.getByRole('region', { name: 'Today' }).getByRole('button', { name: /^Daily Hard/ })).toContainText('1 friend solved');

  // His solve is on the Everyone leaderboard. Checked as Bob, whose own row always shows (as
  // "Your place" if he's outside the top 50): the database outlives a run when the API is reused
  // locally, so other tests' solvers can push him out of Alice's top 50.
  await bob.page.goto(`/leaderboard/${today()}?difficulty=hard`);
  await expect(bob.page.getByRole('heading', { name: 'Leaderboards' })).toBeVisible();
  await expect(bob.page.getByRole('main')).toContainText(bobName);

  // And on Alice's Friends leaderboard, which only holds her and her friends.
  await alice.page.goto(`/leaderboard/${today()}?difficulty=hard`);
  await alice.page.getByRole('tab', { name: 'Friends' }).click();
  await expect(alice.page.getByRole('list', { name: /^Friends/ })).toContainText(bobName);

  await alice.context.close();
  await bob.context.close();
});

test('friends of friends are suggested, and a request can be sent from a leaderboard name', async ({ browser, request }) => {
  const { hard } = await dailies(request);
  const [carol, dave, erin] = await Promise.all([newPlayer(browser, { google: true }), newPlayer(browser, { google: true }), newPlayer(browser, { google: true })]);
  const name = (p: { uid: string }, first: string) => `${first} ${p.uid.slice(-6)}`;
  for (const [p, first] of [
    [carol, 'Carol'],
    [dave, 'Dave'],
    [erin, 'Erin'],
  ] as const) {
    await api(request, p, 'PATCH', '/api/players/me', { displayName: name(p, first) });
  }
  // Carol and Erin both know Dave, so each is someone the other may know.
  await befriend(request, carol, dave);
  await befriend(request, dave, erin);

  await carol.page.goto('/friends');
  const suggestions = carol.page.getByRole('list', { name: 'People you may know' });
  await expect(suggestions).toContainText(name(erin, 'Erin'));
  await expect(suggestions).toContainText(`Friends with ${name(dave, 'Dave')}`);

  // Fay has never heard of Carol, but finds her on today's leaderboard and asks to be friends.
  const fay = await newPlayer(browser, { google: true });
  await solveViaApi(request, carol, hard);
  await solveViaApi(request, fay, hard);
  await fay.page.goto(`/leaderboard/${today()}?difficulty=hard`);
  await fay.page.getByRole('button', { name: `${name(carol, 'Carol')}: profile and friend request` }).click();
  await fay.page.getByRole('button', { name: `Add ${name(carol, 'Carol')} as a friend` }).click();
  await expect(fay.page.getByRole('status').filter({ hasText: 'Request sent' })).toBeVisible();

  // Carol sees it.
  await carol.page.reload();
  await expect(carol.page.getByRole('list', { name: 'Friend requests' })).toContainText('Anonymous');

  for (const p of [carol, dave, erin, fay]) await p.context.close();
});

test('the leaderboard date picker moves between days', async ({ browser }) => {
  const { page, context } = await newPlayer(browser);
  await page.goto(`/leaderboard/${today()}`);
  await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled();

  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page).toHaveURL(new RegExp(`/leaderboard/${today(-1)}`));
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(page).toHaveURL(new RegExp(`/leaderboard/${today()}`));

  await page.getByLabel('Show the leaderboards for').fill(today(-2));
  await expect(page).toHaveURL(new RegExp(`/leaderboard/${today(-2)}`));
  await context.close();
});
