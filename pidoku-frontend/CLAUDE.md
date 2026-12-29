# Frontend (`pidoku-frontend/src`)

React 19 + Vite, with daisyUI + Tailwind 4. Built with npm, not part of the Gradle build. The project's
goals, rules and commands are in the root `CLAUDE.md`; how the e2e tests run is in `e2e/README.md`.

## Structure

Folders go by feature, as the API's packages do. A feature's pages, their parts, its logic and its tests sit
together. Lowest layer first: a folder uses only the ones above it in this table, never one in its own row.
`layers.test.ts` fails otherwise; a new folder goes in its `LAYERS` and here.

| Layer | Folders | Holds |
|---|---|---|
| 1 | `game` | Pure rules: the reducer, hints, keys, formatting, penalties, strategies, difficulty, cosmetics |
| 2 | `storage`, `puzzles` | How this browser keeps things: localStorage helpers, each puzzle's progress, solves in IndexedDB. The bundled puzzles |
| 3 | `api` | `http.ts` (every call goes through it), sign-in, `useLoad` and `useAction`, the calls several features make, and what's queued to send later |
| 4 | `ui` | Parts any page can use, which know nothing about players or puzzles: `Card`, `LoadStatus`, `ErrorText`... |
| 5 | `player`, `board` | Who's playing: Google sign-in, `SignInCard`, `SupporterCard`, `useStreak`. The board, everything around it (controls, hints, keys, stats) and Pi |
| 6 | `friends`, `practice`, `tutorial` | |
| 7 | `leaderboard`, `breakdown`, `stats` | `stats` includes the Lab, the patterns and the charts |
| 8 | `play` | The solo game and its result |
| 9 | `party`, `home`, `profile`, `you` | `you` is the `/me` pages |
| 10 | `app` | Routes, loading pages on demand, SEO, the old address's move screen, the privacy page. `main.tsx` starts it |
| 11 | `prerender` | Renders the public pages to HTML at build time |

- **A feature's calls to the API, with the types they answer with, are in its `api.ts`; what it keeps in this
  browser is in its `storage.ts`.** When a second feature needs one, import it from there if the layers allow,
  or move it down.
- `requestAsPlayer` signs a call with the player's token, `withOptionalToken` when signing in is optional.
- **Never rename a storage key** (`pidoku:...`): players would lose what's saved under it.
- **A component shows, a hook coordinates, a plain function decides.** What to do goes in a plain file beside the
  hook that does it: `play/attempt.ts` and `useAttempt.ts`, `board/hintState.ts` and `useHints.ts`.
- **One page per file.** Split out a part when it has its own state or is used twice, not at a line count.
- Look in `ui/`, `player/` and `board/` before writing a part of your own.
- Don't give two files names that differ only in case (`practice.ts`, `Practice.tsx`): on a Mac or Windows an import
  can load the wrong one.
- **Load with `useLoad`, act with `useAction`** (both in `api/`). `useLoad` fetches what a page shows; `useAction`
  runs what its buttons do, and says when it's busy and what went wrong. Don't write loading, busy or error
  state by hand, unless there are more outcomes than done or failed (`AddFriendPage`), a failure is one of the
  states of something bigger (`DrillBoard`), or it's about moves already on the board, several of which can be
  on their way at once (`CoopGame`).
- Calls go to relative `/api` URLs. In production Firebase Hosting rewrites `/api/**` to Cloud Run
  (`firebase.json`), so the app is same-origin with no CORS. When the API is unreachable, the home screen
  offers the bundled puzzles in `src/puzzles/*.json`, which are engine `Main` output from `output/`.
- `tutorial/tutorial.json` and `practice/lessons.json` are written by the engine (`exportTutorial`,
  `exportLessons`). Don't edit them by hand.

## Copied from the Java code

Change both sides together. In `src/`:

| File | Mirrors | Checked by a test against the Java source |
|---|---|---|
| `game/rules.ts` | `PidokuRules` | `rules.test.ts` |
| `game/difficulty.ts` | the API's `Difficulty`; `pidoku.daily.difficulties` | `difficulty.test.ts` |
| `game/strategies.ts` | `StrategyEnum` | `strategies.test.ts` |
| `stats/patterns.ts` | `SolvePatterns.MIN_TIMES`, `MIN_PUZZLES` | `patterns.test.ts` |
| `party/party.ts` | `PartyService.FREE_PARTIES`, `WINDOW`, `MAX_PUZZLES`; `ShareCodeGenerator.ALPHABET`, `LENGTH` | `party.test.ts` |
| `practice/practice.ts` | `PracticeService.FREE_DRILLS`, `HINTS` | `practice.test.ts` |
| `game/penalties.ts` | `Penalties` | `penalties.test.ts` |
| `game/moveLog.ts` | `SolveLog.MAX_PLACEMENTS`, `MAX_HINTS`; `SolveComparison.Placement.RESUMED` | `moveLog.test.ts` |

Those tests import the Java files by path, so moving or renaming one fails `npm test` while Gradle still passes.

## Playing a puzzle

- The solo game, races, co-op, drills and the tutorial share one board: `BoardLayout`, `GameStats`, `HintBox` with
  `useHints`, and `useGameKeys`. A change to how the board looks or takes keys goes there, once.
- `play/Game.tsx` puts the solo game together from a hook for each thing that happens around the rules: the clock,
  the copy kept in this browser, the attempt on the server, progress sync, the celebration.
- **`useMoveLog` is called before `useAttempt`** (and before a race's completion): effects run in the order they're
  called, and a solve is sent with the log.
- **Every move goes through the game's `play`**, which counts the time up to it first. Leaderboards rank that time.
- Nothing is saved or sent before Start on a daily or a challenge.

## Tests

- Tests run in Node. One that needs a page starts with `// @vitest-environment jsdom` and uses React
  Testing Library; call its `cleanup` in `afterEach`.
- `storage/testStorage.ts` gives a test in Node a localStorage. `api/testApi.ts` fakes sign-in and `fetch`, to test
  an `api.ts`.
- `board/testBoard.ts` plays on a board: a puzzle three digits from solved, and what a player does with it. With
  `vi.useFakeTimers()`, time passes only when a test says so (`pass(ms)`). `party/testParty.ts` makes up a party.
- Test plain functions first. Test a component or hook for what it does, not how it works inside.
- Lint fails on import cycles (`import/no-cycle`): move what both files need into a third, lower down.

## Routes and prerendering

- **A page loads when it's opened**, with its feature's other pages (`app/lazyPages.ts`). Home, puzzles, the
  tutorial and the privacy page come with the app: they're what people arrive on. A new page goes in
  `lazyPages.ts`; importing it in `App.tsx` directly would make every visitor download it.
- After a deploy, a tab left open asks for files that are gone. `app/loadPage.ts` then reloads the app, once and
  never offline. If that doesn't help, `PageBoundary` shows the message with Retry, as it does for a page that breaks.
- `npm run build` prerenders the public pages (home, tutorial, practice and its lessons, privacy) to their
  own HTML (`src/prerender/`, `scripts/prerender.mjs`), plus `404.html` and `sitemap.xml`. `app/seo.ts` holds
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
  browser also keeps today's and tomorrow's dailies (`src/home/dailies.ts`), shown at once and refreshed in
  the background.

## Breakdown, stats and the Lab

- The browser keeps every player's move log and `POST`s it (digits, hint times and notes) from the result
  screen and the breakdown page. "I wasn't stuck" marks are sent as changes (`notStuck`, `takenBack`), so go
  through `src/breakdown/notStuck.ts`, not `fetchBreakdown`.
- The breakdown's wording, time lost, phases and tip retries are computed here, in a plain file for each topic
  (`steps`, `moves`, `mistakes`, `stuck`, `tips`, `replay`, `wording`), tested with `testBreakdown.ts`. What it
  may tell a player follows `docs/ROADMAP.md`, "Rules for comparing with the solver": one solve is described,
  never advised on, and when unsure, say nothing.
- What the server keeps is listed on the privacy page (`app/PrivacyPage.tsx`): keep the two in step.
- The stats page and the supporters' Lab (`/me/stats`, `/me/stats/lab`) do their sums in the browser. The math
  is in `stats/{solveStats,tuning}.ts` and `stats/lab/{lab,digitStats,piDigits}.ts`. After changing the Lab's learning curve or
  odds, run `node scripts/odds-check.mjs`.
