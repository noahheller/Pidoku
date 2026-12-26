# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Pidoku is Sudoku where every row, column and box holds the first nine digits of π (3 1 4 1 5 9 2 6 5):
**1 and 5 appear twice, 7 and 8 never**. Standard Sudoku logic and tooling don't carry over, so the
generator, solver, hint logic and difficulty rating are all custom. Plans, design decisions and
milestones are in `docs/ROADMAP.md`. Running locally and deploying are covered in `docs/DEVELOPMENT.md`,
and the endpoints in `docs/API.md`.

## Goals

- A daily puzzle game that's fun to play with friends, and a project to show on a resume.
- When goals conflict, resume quality wins: clean, well-tested code comes before shipping features sooner.
- **Current focus: code cleanup.** Make the code reusable, extendable and maintainable, without changing
  what the game does. Don't suggest or start new features unless asked.

## Working with me

- **Show a short plan and wait for an OK before any code change**, even a small one. For big changes, split
  the plan into phases and stop after each one, with tests passing, so I can review and commit.
- Within an approved plan, these don't need a separate OK: fixing small bugs, tidying the files being changed,
  adding missing tests, and correcting docs or notes that the work made outdated. List them at the end.
- Ask instead of assuming when a choice changes what gets built.
- Explain what changed in plain words, not as a raw diff.
- Use the Explanatory style: teach as you go, with short insights about this codebase and why a choice was made.
  Still start with whether I need to do or decide anything.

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
npm run build               # tsc -b && vite build, then prerenders the public pages
npm run e2e                 # Playwright; starts bootTestRun + the e2e build itself
npm run e2e -- --project=phone tutorial      # one project, files matching "tutorial"
```

CI (`.github/workflows/ci.yml`) runs `./gradlew build`, then frontend lint/test/build, then e2e, on every PR.
A merge to `main` deploys: image built with the AOT cache, then migrations, then the API, then hosting.

## Architecture

Three modules, each with its own `CLAUDE.md` holding the details. Those load on their own when a file in the
module is opened; for a plan or a change that spans modules, read each one's first.

- `pidoku-engine`: a plain Java library with the rules, solvers, generator, difficulty rating, explanations and
  the comparison of a player's solve with the solver.
- `pidoku-api`: Spring Boot 4, depends on the engine. One image serves the API, runs the nightly job that
  generates puzzles ahead of time (never per request), and runs the migrations.
- `pidoku-frontend`: React 19 + Vite, built with npm and not part of the Gradle build. Firebase Hosting serves
  it and forwards `/api/**` to the API on Cloud Run.

What crosses modules:

- The frontend copies some rules and limits from the Java code. Change both sides together; the list is in
  `pidoku-frontend/CLAUDE.md`.
- The engine writes `tutorial.json`, `lessons.json` and `combos.json` into the other two modules. Never edit
  them by hand.
- Remove an endpoint the frontend no longer calls instead of keeping it as deprecated, but in a later release than
  the frontend change: a merge deploys the API before the frontend, so the live app would still be calling it.
- Changing generation or scoring needs an engine version bump, and adding a strategy touches the engine and the
  frontend: both are in `pidoku-engine/CLAUDE.md`.
