# API (`dev.noahheller.pidoku.pidokuapi`)

Spring Boot 4, on top of `pidoku-engine`. The project's goals, rules and commands are in the root
`CLAUDE.md`: above all, never read `pidoku-api/.env`. The endpoints are in `docs/API.md`.

Packaged by feature (`puzzle`, `daily`, `attempt`, `player`, `friend`, `leaderboard`, `streak`,
`profile`, `event`, `generation`, `practice`, `party`, `breakdown`, `solvelog`, `stats`, `supporter`), plus
`web` (errors, and how enums appear in the API), `config` (security, `Clock` and startup) and `common`
(helpers that import no feature: `SqlTimes`, `RollingLimit`, `NoteMasks`, `Strategies`, `ShareCodeGenerator`).

The packages are layers: each uses only the ones below it, never one beside it. `PackageLayersTest` lists them and
checks. Where a lower one needs something of a higher one, it has an interface the higher one implements
(`player.PlayerData`, `attempt.RaceDeadlines`).

## Conventions

- An error the API means to send is a subclass of `web/ApiException`, which becomes `application/problem+json`.
  The app shows its `detail` to players, so write it for them.
- Endpoints that need a player take `@CurrentPlayer Player player` as their **last** parameter: it creates the player
  on their first request, and a request refused before that creates none (`CurrentPlayerTest` checks). One with a
  constraint directly on a parameter, or its own check in the method, calls `PlayerService.forToken` itself, and one
  that works signed out uses `PlayerService.find`, which never creates a player.
- "Now" comes from the injected `Clock`, in SQL too (pass it as a parameter, not `now()`), so tests can set it.
- Lock a row before changing it based on what was read (`AttemptRepository.findForUpdate`, `PartyRepository.lock`,
  `PlayerLocks` for players).
  Hibernate writes every column of a changed entity, so a stale read can undo another request's change.
- Entities are JPA; joins, reports and upserts are SQL through `JdbcClient`. Pass and read times with `SqlTimes`,
  and check for a supporter with `Player.isSupporterSql`.

## Profiles

One container image runs in three modes, chosen by Spring profile; `default` is for development:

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

## Puzzles and attempts

- Puzzles are never generated per request (Expert and Fiendish take 4–11 s).
- `Difficulty` is stored by name under a CHECK constraint. Adding a value needs a migration and an
  engine profile mapping in `EnginePuzzleGenerator`.
- Attempts are timed by the server: it records the start, accepts completion only with the solved grid, and
  caps the client's pause-aware time at observed wall-clock time.
- `HintService` runs the engine's `nextMove` on the player's board and charges `Penalties`, which
  `pidoku-frontend/src/game/penalties.ts` mirrors for display.
- "Today" is the player's local date. The API only serves dates that are today somewhere (UTC yesterday
  to tomorrow).
- Complete daily responses are CDN-cached by Firebase Hosting, so an API change that alters them needs
  a hosting deploy to clear the cache.

## Players, practice, friends and parties

- Auth is Firebase ID tokens checked as a plain OAuth2 JWT resource server. The `e2e` profile instead
  accepts `Bearer e2e.<uid>` tokens.
- **A new table that points at `players`** goes in its feature's `PlayerData` (`merge` and `delete`, which run when an
  anonymous player signs in to a Google one and when a player is deleted), and gets a row in `support/PlayerRows`.
  `PlayerMergeTest` and `PlayerDeletionTest` find such tables in Postgres's catalog and fail on one that's missing.
- Practice drills are free up to `PracticeService.FREE_DRILLS` (3) started per rolling 24 hours, unlimited
  for supporters, counted on the server (`pidoku-frontend/src/game/practice.ts` mirrors the number).
  Lessons are free and graded in the browser. The SQL is in `DrillRepository`.
- Friendships are made only by request (`FriendRequestService`), and sending or accepting one needs Google.
- Parties (`party/`, races and co-op) need Google to host, 3 per rolling week (`PartyService.FREE_PARTIES`,
  mirrored in `pidoku-frontend/src/game/party.ts`, checked by `party.test.ts`), unlimited for supporters.
  They're polled at the server's `pollAfterMs` and moved on lazily as they're read (`PartyService.settle`),
  with no scheduler. Race solves are ordinary attempts (`attempts.party_id`) timed by the wall clock; co-op
  makes no attempts. The SQL is in `PartyRepository` and `CoopRepository`; ranking, who's away and the team's time
  are in `RaceStandings` and `CoopStandings`, tested without a database; `PartyStateAssembler` builds the response.

## Supporters: breakdown, patterns and stats

- Supporters (Ko-fi, `supporter/`) get `/p/{shareCode}/breakdown`. Its "Your solve" tab is
  `BreakdownService` running `SolveComparison` within `COMPARISON_BUDGET` (300 ms; leave it as is). It decides who
  sees what; `SolveSubmission` checks what the browser sent, and `BreakdownMapper` turns the engine's result into JSON.
- The browser keeps every player's move log and `POST`s it (digits, hint times and notes) from the result
  screen and the breakdown page. The server keeps only supporters' solves (`solvelog/`, `attempt_placements`,
  latest solve per puzzle): digits, hint times, when they filled in notes across the board, and the moments
  they marked "I wasn't stuck". **Never the notes themselves.** Null marks mean "not known", which isn't "none".
- The `POST` saves the marks when its log is the kept solve; `GET` changes nothing. Marks are sent as
  changes (`notStuck`, `takenBack`).
- What's kept is listed on the privacy page (`pidoku-frontend/src/components/PrivacyPage.tsx`): keep the two
  in step. Prefer sending what the analysis needs in the request over storing new data.
- `/me/patterns` is `PatternsService`: the latest 100 kept solves in one query, 1.5 s for all of them,
  nothing stored.
- The stats page and the Lab do their sums in the browser from `SolvesService` (every finished puzzle;
  `counts` marks the one averages go by) and `DigitsService` (kept solves, timed by the engine's `SolvePace`).

## Tests

API tests extend `support/IntegrationTest` (full app + Testcontainers Postgres, every table emptied per test).
For two requests arriving at once, `support/OverlappingRequests` holds the first one's transaction open until the
second is waiting on its lock, so a race happens the same way on every run.
