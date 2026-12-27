# Frontend (`pidoku-frontend/src`)

React 19 + Vite, with daisyUI + Tailwind 4. Built with npm, not part of the Gradle build. The project's
goals, rules and commands are in the root `CLAUDE.md`; how the e2e tests run is in `e2e/README.md`.

## Structure

- `game/` holds the pure, Vitest-tested logic: notes and auto-notes, hints, penalties, daily stats,
  localStorage progress and cross-device `sync`. `components/` holds the React UI.
- `ui/` holds the parts any page can use (`Card`, `LoadStatus`, `Spinner`, `ErrorText`, `CopyButton`...), which
  know nothing about players or puzzles. `player/` holds what depends on who's playing: `SignInCard`,
  `SupporterCard`, `PlayerName`, `useStreak`. Look in both before writing one of your own.
- **Load with `useLoad`, act with `useAction`** (both in `api/`). `useLoad` fetches what a page shows; `useAction`
  runs what its buttons do, and says when it's busy and what went wrong. Don't write loading, busy or error
  state by hand, unless there are more outcomes than done or failed (`AddFriendPage`).
- `api/client.ts` always calls relative `/api` URLs. In production Firebase Hosting rewrites `/api/**`
  to Cloud Run (`firebase.json`), so the app is same-origin with no CORS. When the API is unreachable,
  it falls back to bundled puzzles in `src/puzzles/*.json`, which are engine `Main` output from `output/`.
- `tutorial/tutorial.json` and `practice/lessons.json` are written by the engine (`exportTutorial`,
  `exportLessons`). Don't edit them by hand.

## Copied from the Java code

Change both sides together. In `game/`:

| File | Mirrors | Checked by a test against the Java source |
|---|---|---|
| `rules.ts` | `PidokuRules` | `rules.test.ts` |
| `difficulty.ts` | the API's `Difficulty`; `pidoku.daily.difficulties` | `difficulty.test.ts` |
| `strategies.ts` | `StrategyEnum` | `strategies.test.ts` |
| `patterns.ts` | `SolvePatterns.MIN_TIMES`, `MIN_PUZZLES` | `patterns.test.ts` |
| `party.ts` | `PartyService.FREE_PARTIES`, `WINDOW`, `MAX_PUZZLES`; `ShareCodeGenerator.ALPHABET`, `LENGTH` | `party.test.ts` |
| `practice.ts` | `PracticeService.FREE_DRILLS`, `HINTS` | `practice.test.ts` |
| `penalties.ts` | `Penalties` | `penalties.test.ts` |
| `moveLog.ts` | `SolveLog.MAX_PLACEMENTS`, `MAX_HINTS`; `SolveComparison.Placement.RESUMED` | `moveLog.test.ts` |

Those tests import the Java files by path, so moving or renaming one fails `npm test` while Gradle still passes.

## Tests

- Tests run in Node. One that needs a page starts with `// @vitest-environment jsdom` and uses React
  Testing Library; call its `cleanup` in `afterEach`.
- Test plain functions first. Test a component or hook for what it does, not how it works inside.
- Lint fails on import cycles (`import/no-cycle`): move what both files need down into `game/`.

## Routes and prerendering

- `npm run build` prerenders the public pages (home, tutorial, practice and its lessons, privacy) to their
  own HTML (`src/prerender/`, `scripts/prerender.mjs`), plus `404.html` and `sitemap.xml`. `seo.ts` holds
  each page's title, description and canonical link, and whether it's indexed. Other routes are served
  `app.html`, the unrendered shell, marked noindex; anything else gets a real 404.
- **A new route needs a rewrite and an `X-Robots-Tag` header in `firebase.json`**, or a place in `seo.ts` if
  it's public; `seo.test.ts` fails until it has one.
- Prerendering runs the app in Node with no storage and no effects, so code that runs during render must
  cope with `localStorage` being missing.

## Dailies

- "Today" is the player's local date. The API only serves dates that are today somewhere (UTC yesterday
  to tomorrow). The e2e tests run in UTC.
- Complete daily responses are CDN-cached by Firebase Hosting. The CDN often misses at this traffic, so the
  browser also keeps today's and tomorrow's dailies (`src/api/dailies.ts`), shown at once and refreshed in
  the background.

## Breakdown, stats and the Lab

- The browser keeps every player's move log and `POST`s it (digits, hint times and notes) from the result
  screen and the breakdown page. "I wasn't stuck" marks are sent as changes (`notStuck`, `takenBack`), so go
  through `src/api/notStuck.ts`, not `fetchBreakdown`.
- The breakdown's wording, time lost, phases and tip retries are computed here (`game/breakdown.ts`). What it
  may tell a player follows `docs/ROADMAP.md`, "Rules for comparing with the solver": one solve is described,
  never advised on, and when unsure, say nothing.
- What the server keeps is listed on the privacy page (`components/PrivacyPage.tsx`): keep the two in step.
- The stats page and the supporters' Lab (`/me/stats`, `/me/stats/lab`) do their sums in the browser. The math
  is in `game/{solveStats,tuning,lab,digitStats,piDigits}.ts`. After changing the Lab's learning curve or
  odds, run `node scripts/odds-check.mjs`.
