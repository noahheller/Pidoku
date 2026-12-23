# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Pidoku is Sudoku where every row, column and box holds the first nine digits of π (3 1 4 1 5 9 2 6 5):
**1 and 5 appear twice, 7 and 8 never**. Standard Sudoku logic and tooling don't carry over, so the
generator, solver, hint logic and difficulty rating are all custom. Plans, design decisions and
milestones are in `docs/ROADMAP.md`. Running locally and deploying are covered in `docs/DEVELOPMENT.md`,
and the endpoints in `docs/API.md`.

## Rules

- **Never read `pidoku-api/.env`** or use its values. It holds the Neon credentials. To run the API
  without it, use `./gradlew :pidoku-api:bootTestRun` (Testcontainers Postgres, runs from `build/e2e`
  so `.env` is never loaded, port 8181). `scripts/dev.sh` and plain `bootRun` load `.env`; don't run them.
- **Never `git commit` or `git push`.** Leave changes uncommitted for the developer. Create new branches with `--no-track`.
- Never edit a Flyway migration that has run on a shared database. Add the next `V<n>__*.sql` instead.
  Don't use `flyway repair`.
- **Write American English everywhere**: the app's text, comments, docs and names ("color", "center", "math",
  "practice", "toward"), never British. The stored party status `CANCELLED` keeps its spelling, and so do old migrations.
- **Share screenshots after a large UI change** (a new feature, page or dialog, or a redesign; not a small fix or
  wording change), without being asked. Show the new screens and their main states at desktop and phone sizes,
  and in both light and dark. Take them from the running app, never a mock-up: a throwaway `pidoku-frontend/e2e/*.e2e.ts`
  using `support.ts` and `page.screenshot` runs at both sizes (delete it afterward; run `npm run build:e2e` first if
  a server is already up on :4181, or it shows the old build). Save them outside the repo, look at each one and fix
  what's wrong, then end your message with each file's absolute path and what it shows. If you couldn't take them, say why.

## Commands

Requires JDK 25, Node 22+, and Docker for the API tests (Testcontainers).

```bash
./gradlew build                                   # engine + API: compile and all tests (what CI runs)
./gradlew :pidoku-engine:test
./gradlew :pidoku-engine:test --tests 'dev.noahheller.pidokuengine.strategy.StrategySoundnessTest'
./gradlew :pidoku-api:test --tests '*HintControllerTest'
./gradlew :pidoku-engine:exportTutorial           # regenerate pidoku-frontend/src/tutorial/tutorial.json
./gradlew :pidoku-api:bootTestRun                 # API on :8181 with a throwaway Postgres + today's dailies

cd pidoku-frontend
npm run dev                 # :5173, proxies /api to :8080 (API_PROXY=... to point elsewhere)
npm run lint                # oxlint
npm test                    # vitest run
npx vitest run src/game/rules.test.ts        # one file; add -t '<name>' for one test
npm run build               # tsc -b && vite build
npm run e2e                 # Playwright; starts bootTestRun + the e2e build itself
npm run e2e -- --project=phone tutorial      # one project, files matching "tutorial"
```

CI (`.github/workflows/ci.yml`) runs `./gradlew build`, then frontend lint/test/build, then e2e, on every PR.
A merge to `main` deploys: image built with the AOT cache, then migrations, then the API, then hosting.

## Architecture

Three modules: `pidoku-engine` (plain Java library), `pidoku-api` (Spring Boot 4, depends on the
engine), and `pidoku-frontend` (React 19 + Vite, built with npm and not part of the Gradle build).

### Engine (`dev.noahheller.pidokuengine`)

- `PidokuRules` defines the digit multiset. Doubled digits run through everything: a unit needing
  two 5s with exactly two cells left for them is a placement, and placing a 1 or 5 costs 1.5x in scoring.
- `strategy/StrategyEnum` is the registry of human techniques, **ordered cheapest first**, each with a
  `cost` and `Tier`. `HumanPidokuSolver` always takes the easiest available move: placements (singles) first,
  then eliminations. `nextMove()` is the same step without mutating anything; the API's hints use it.
- `searching/DifficultyScorer` turns a `SolveTrace` into a score from the hardest step, the top-N
  step costs, Pelánek's dependency metric (open singles over the first 25 steps) and placements.
  `DifficultyProfile` (trivial to fiendish) bounds score, tier and strategy uses for generation.
  `PidokuBuilder` / `HumanPidokuGenerator` generate to a profile from a seed (deterministic).
  `PidokuBacktrackSolver` checks that a solution is unique.
- `explain/MoveExplainer` turns a move into player-facing wording and highlights. It feeds the
  API's hints and drills, the frontend tutorial (via `exportTutorial`) and the practice lessons
  (`LessonExport`, via `exportLessons`).
- `explain/SolveComparison` judges a player's solve against the solver for the supporters' breakdown:
  each digit's technique, the eliminations it needed (credited on digits alone, notes used only for
  what the board offered), where they got stuck, and tips (boards to try) at the three longest stuck
  moments. It's the only judge of what the notes showed (`NotesCheck`) and of slip or guess (`Mistake`);
  both can answer "can't tell", and then the page says nothing. It runs per request under a time budget.
- `explain/SolvePatterns` adds up many `SolveComparison`s into "Your patterns", the only part that gives
  a player advice. `SolvePatternsSimulationTest` measures how often it's wrong: rerun it and update the
  numbers in `SolvePatterns` after changing a threshold or the stuck detection. The rules for all of this are
  in `docs/ROADMAP.md`, "Rules for comparing with the solver": one solve is described, never advised on,
  and when unsure, say nothing.
- `practice/DrillExtractor` cuts "find the move" drills out of a solve. Singles are judged on the
  digits alone, as a player finds them (the app shows no notes); everything else on the solver's
  notes at that step (from bare digits a pair is nearly always open, so triples and wings would
  never come up). `DrillGrader` accepts any move of the technique.
- The engine version in `pidoku-engine/build.gradle` is stamped on every stored puzzle. **Bump it when
  generation or scoring changes.** Past bumps came with a migration that regenerates future dailies
  (e.g. `V10__regenerate_future_dailies_engine_1_2.sql`).

**Adding a strategy touches several places.** The `Strategy` implementation and its `StrategyEnum`
entry (in cost order), `MoveExplainer` wording, and a `TECHNIQUES` entry in
`pidoku-frontend/src/game/strategies.ts`. `strategies.test.ts` reads `StrategyEnum.java`'s source and
fails if one is missing. Also check the `DifficultyProfile` limits. `StrategySoundnessTest`
property-tests every strategy against random solved boards. After changing explanations, rerun
`exportTutorial` and `exportLessons`: `TutorialExportTest` and `LessonExportTest` fail while
`tutorial.json`, `lessons.json` or the supporters' `combos.json` (in `pidoku-api` resources, served by the API) is stale. A new technique also needs lesson boards in
`LessonExport.BOARDS`, picked with `./gradlew :pidoku-engine:lessonBoards --args=150`; if an engine
change moves a lesson board off its technique, `exportLessons` fails and names it. Practice mode
also lists lessons in `pidoku-frontend/src/game/practice.ts` (`LESSON_TECHNIQUES`, and `PLACING` for
one that places digits), `practice/lessonText.ts` and a badge drawing in `components/LessonBadge.tsx`;
tests fail while any is missing.

### API (`dev.noahheller.pidoku.pidokuapi`)

Packaged by feature (`puzzle`, `daily`, `attempt`, `player`, `friend`, `leaderboard`, `streak`,
`profile`, `event`, `generation`, `practice`, `party`, `breakdown`, `solvelog`, `stats`, `supporter`). One container image runs in three modes, chosen by Spring profile:

- **default**: tests, `bootRun`. Flyway migrates on startup and Hibernate runs `ddl-auto=validate`.
- **`api`**: the Cloud Run service, enabled only through Spring AOT (`-Dspring.aot.enabled=true`;
  `processAot` is built with this profile). No Flyway, no schema check, no DB connection at startup,
  all for cold starts. `ApiProfileTest` boots this profile (without AOT). The bean set is fixed at
  build time, so profile-conditional beans behave as if `api` were active.
- **`generator`**: `GeneratorJob` fills dailies 31 days ahead, tops up the random pool and cuts
  practice drills from new pool puzzles (`DrillRefiller`, at most 3 per technique per puzzle), then exits.
  `EnginePuzzleGenerator` is the only class that calls the engine's generator.
- **`migrate`**: runs Flyway and exits. CI runs it before deploying the service, so a migration must
  stay compatible with the previous API version.

Puzzles are never generated per request (Expert and Fiendish take 4–11 s). Attempts are timed by the
server: it records the start, accepts completion only with the solved grid, and caps the client's
pause-aware time at observed wall-clock time. `HintService` runs the engine's `nextMove` on the
player's board and charges `Penalties`, which `pidoku-frontend/src/game/penalties.ts` mirrors for display.
Practice drills are free up to `PracticeService.FREE_DRILLS` (3) started per rolling 24 hours, unlimited
for supporters, counted on the server (`pidoku-frontend/src/game/practice.ts` mirrors the number).
Lessons are free and graded in the browser. Friendships are made only by request (`FriendRequestService`),
and sending or accepting one needs Google. Parties (`party/`, races and co-op) need Google to host, 3 per
rolling week (`PartyService.FREE_PARTIES`, mirrored in `pidoku-frontend/src/game/party.ts`, checked by
`party.test.ts`), unlimited for supporters. They're polled at the server's `pollAfterMs` and moved on
lazily as they're read (`PartyService.settle`), with no scheduler. Race solves are ordinary attempts
(`attempts.party_id`) timed by the wall clock; co-op makes no attempts. A new per-player table must be added to
`PlayerService.mergeAnonymous` and `delete`, and to the `TRUNCATE` in `support/IntegrationTest`.
Supporters (Ko-fi, `supporter/`) get `/p/{shareCode}/breakdown`. Its "Your solve" tab is
`BreakdownService` running `SolveComparison` within `COMPARISON_BUDGET` (300 ms; leave it as is). The browser
keeps every player's move log and `POST`s it (digits, hint times and notes) from the result screen and
the breakdown page. The server keeps only supporters' solves (`solvelog/`, `attempt_placements`, latest
solve per puzzle): digits, hint times, when they filled in notes across the board, and the moments they
marked "I wasn't stuck". **Never the notes themselves.** Null marks mean "not known", which isn't "none".
The `POST` saves the marks when its log is the kept solve; `GET` changes nothing. Marks are sent as
changes (`notStuck`, `takenBack`), so in the browser go through `src/api/notStuck.ts`, not `fetchBreakdown`.
What's kept is listed on the privacy page (`PrivacyPage.tsx`): keep the two in step.
Prefer sending what the analysis needs in the request over storing new data. The wording, time lost,
phases and tip retries are computed in the browser (`pidoku-frontend/src/game/breakdown.ts`).
The stats page and the supporters' Lab (`/me/stats`, `/me/stats/lab`) do their sums in the browser from
`SolvesService` (every finished puzzle; `counts` marks the one averages go by) and `DigitsService` (kept solves,
timed by the engine's `SolvePace`). The math is in `pidoku-frontend/src/game/{solveStats,tuning,lab,digitStats,piDigits}.ts`.
After changing the Lab's learning curve or odds, run `node scripts/odds-check.mjs` in `pidoku-frontend`.
Supporters also get `/me/patterns` (`PatternsService`: the latest 100 kept solves in one query, 1.5 s for
all of them, nothing stored). `pidoku-frontend/src/game/patterns.ts` mirrors `SolvePatterns.MIN_TIMES` and
`MIN_PUZZLES`, checked by `patterns.test.ts`.
Auth is Firebase ID tokens checked as a plain OAuth2 JWT resource server. The `e2e` profile instead
accepts `Bearer e2e.<uid>` tokens.

`Difficulty` is stored by name under a CHECK constraint. Adding a value needs a migration and an
engine profile mapping in `EnginePuzzleGenerator`.

API tests extend `support/IntegrationTest` (full app + Testcontainers Postgres, tables truncated per test).

### Frontend (`pidoku-frontend/src`)

- `game/` holds the pure, Vitest-tested logic. `rules.ts` mirrors the engine's `PidokuRules`. The
  rest covers notes and auto-notes, hints, penalties, daily stats, localStorage progress and
  cross-device `sync`. `components/` holds the React UI (daisyUI + Tailwind 4).
- `api/client.ts` always calls relative `/api` URLs. In production Firebase Hosting rewrites `/api/**`
  to Cloud Run (`firebase.json`), so the app is same-origin with no CORS. When the API is unreachable,
  it falls back to bundled puzzles in `src/puzzles/*.json`, which are engine `Main` output from `output/`.
- `npm run build` prerenders the public pages (home, tutorial, practice and its lessons, privacy) to their
  own HTML (`src/prerender/`, `scripts/prerender.mjs`), plus `404.html` and `sitemap.xml`. `seo.ts` holds
  each page's title, description and canonical link, and whether it's indexed. Other routes are served
  `app.html`, the unrendered shell, marked noindex; anything else gets a real 404. **A new route needs a
  rewrite and an `X-Robots-Tag` header in `firebase.json`**, or a place in `seo.ts` if it's public;
  `seo.test.ts` fails until it has one. Prerendering runs the app in Node with no storage and no effects,
  so code that runs during render must cope with `localStorage` being missing.
- Complete daily responses are CDN-cached by Firebase Hosting, so an API change that alters them needs
  a hosting deploy to clear the cache. The CDN often misses at this traffic, so the browser also keeps
  today's and tomorrow's dailies (`src/api/dailies.ts`), shown at once and refreshed in the background.
- "Today" is the player's local date. The API only serves dates that are today somewhere (UTC yesterday
  to tomorrow). The e2e tests run in UTC.
