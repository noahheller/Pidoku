# Engine (`dev.noahheller.pidokuengine`)

A plain Java library: rules, solvers, generator, difficulty rating, explanations and the solve comparison.
The project's goals, rules and commands are in the root `CLAUDE.md`.

## How it fits together

- The packages are layers, and each imports only from the ones before it: the root package and `utils`, then
  `searching`, `strategy`, `solving`, `generation`, `explain`, `practice`, `comparison`. `PackageLayersTest`
  fails on an import that goes the wrong way (`Main` and `LessonExport` are its only exceptions).
- `PidokuRules` defines the digit multiset. Doubled digits run through everything: a unit needing
  two 5s with exactly two cells left for them is a placement, and placing a 1 or 5 costs 1.5x in scoring.
  `pidoku-frontend/src/game/rules.ts` mirrors it.
- `strategy/StrategyEnum` is the registry of human techniques, **ordered cheapest first**, each with a
  `cost` and `Tier`. `solving/HumanPidokuSolver` always takes the easiest available move: placements (singles)
  first, then eliminations. `nextMove()` is the same step without mutating anything; the API's hints use it.
- `solving/DifficultyScorer` turns a `SolveTrace` into a score from the hardest step, the top-N
  step costs, Pelánek's dependency metric (open singles over the first 25 steps) and placements.
  `solving/PidokuBacktrackSolver` checks that a solution is unique.
- `generation/DifficultyProfile` (trivial to fiendish) bounds score, tier and strategy uses.
  `PidokuBuilder` / `HumanPidokuGenerator` generate to a profile from a seed (deterministic).
- `explain/MoveExplainer` turns a move into player-facing wording and highlights. It feeds the
  API's hints and drills, the frontend tutorial (via `exportTutorial`) and the practice lessons
  (`LessonExport`, via `exportLessons`).
- `practice/DrillExtractor` cuts "find the move" drills out of a solve. Singles are judged on the
  digits alone, as a player finds them (the app shows no notes); everything else on the solver's
  notes at that step (from bare digits a pair is nearly always open, so triples and wings would
  never come up). `DrillGrader` accepts any move of the technique.

## Engine version

The engine version in `pidoku-engine/build.gradle` is stamped on every stored puzzle. **Bump it when
generation or scoring changes.** Past bumps came with a migration that regenerates future dailies
(e.g. `V10__regenerate_future_dailies_engine_1_2.sql`).

## Comparing a solve with the solver

- `comparison/SolveComparison` judges a player's solve against the solver for the supporters' breakdown:
  each digit's technique, the eliminations it needed (credited on digits alone, notes used only for
  what the board offered), where they got stuck, and tips (boards to try) at the three longest stuck
  moments. It's the only judge of what the notes showed (`NotesCheck`) and of slip or guess (`Mistake`);
  both can answer "can't tell", and then the page says nothing. It runs per request under a time budget.
- It holds the results and `of(...)`, which takes the solve as a `PlayerLog`. The work is in package-private
  classes: `SolveAnalyzer` replays the log and calls `RouteFinder` (what a digit needed), `MoveJudge` (notes, slip
  or guess), `StuckFinder` and `TipFinder`.
- `comparison/SolvePatterns` adds up many `SolveComparison`s into "Your patterns", the only part that gives
  a player advice. `SolvePatternsSimulationTest` measures how often it's wrong: rerun it and update the
  numbers in `SolvePatterns` after changing a threshold or the stuck detection.
  `pidoku-frontend/src/stats/patterns.ts` mirrors `MIN_TIMES` and `MIN_PUZZLES`, checked by `patterns.test.ts`.
- The rules for all of this are in `docs/ROADMAP.md`, "Rules for comparing with the solver": one solve is
  described, never advised on, and when unsure, say nothing.

## Adding a strategy

It touches several places:

1. The `Strategy` implementation and its `StrategyEnum` entry (in cost order). `StrategySoundnessTest`
   property-tests every strategy against random solved boards.
2. The `DifficultyProfile` limits: check they still fit.
3. `MoveExplainer` wording. After changing explanations, rerun `exportTutorial` and `exportLessons`:
   `TutorialExportTest` and `LessonExportTest` fail while `tutorial.json`, `lessons.json` or the supporters'
   `combos.json` (in `pidoku-api` resources, served by the API) is stale.
4. Lesson boards in `LessonExport.BOARDS`, picked with `./gradlew :pidoku-engine:lessonBoards --args=150`.
   If an engine change moves a lesson board off its technique, `exportLessons` fails and names it.
5. In `pidoku-frontend/src`: a `TECHNIQUES` entry in `game/strategies.ts` (`strategies.test.ts` reads
   `StrategyEnum.java`'s source and fails if one is missing), the lesson in `practice/practice.ts`
   (`LESSON_TECHNIQUES`, and `PLACING` for one that places digits), `practice/lessonText.ts` and a badge
   drawing in `practice/LessonBadge.tsx`. Tests fail while any is missing.
