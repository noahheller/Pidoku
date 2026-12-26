package dev.noahheller.pidokuengine.calibration;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Difficulty analysis of prod data exported by {@code analysis/export.sql}: how long people took
 * against what the engine predicted, where they got stuck, and what the generator is making.
 *
 * <pre>./gradlew :pidoku-engine:analyzePuzzles [--args="analysis/data analysis/out"]</pre>
 *
 * Writes {@code summary.md} and per-puzzle/per-solve CSVs to the output directory. Changes nothing;
 * the scoring stays as it is until a fit here justifies a change.
 */
public final class PuzzleAnalysis {

    /** Solves outside this window (active time) are dropped as not real attempts. */
    static final double MIN_SECONDS = 20;
    static final double MAX_SECONDS = 3 * 60 * 60;
    static final double LAMBDA = 1.0;
    static final double TECHNIQUE_LAMBDA = 3.0;
    static final int BOOTSTRAPS = 200;
    /** ROADMAP §9: "a few hundred solves across at least a few dozen puzzles". */
    static final int ENOUGH_SOLVES = 300;
    static final int ENOUGH_PUZZLES = 30;

    static final List<String> DIFFICULTIES = List.of("TRIVIAL", "EASY", "MEDIUM", "HARD", "EXPERT", "FIENDISH");

    private static final ObjectMapper JSON = new ObjectMapper();

    record Puzzle(long id, String source, int size, String givens, String solution, int clues, String difficulty,
                  int score, String hardest, Map<String, Integer> strategyUses, String engineVersion, String dailyDate) {
    }

    record Attempt(long id, long player, long puzzle, boolean completed, Long elapsedMs, Long activeMs, int mistakes,
                   int hintsUsed, boolean late, boolean autoNotes, String lastHintKey, int[] progressValues) {
    }

    record Candidate(String name, List<String> features) {
    }

    static final List<Candidate> CANDIDATES = List.of(
            new Candidate("players only (no puzzle info)", List.of()),
            new Candidate("current score", List.of("score")),
            new Candidate("log(current score)", List.of("log_score")),
            new Candidate("empty cells only", List.of("empty")),
            new Candidate("current terms, refit", List.of("term_max", "term_top", "term_narrow", "term_placements")),
            new Candidate("terms + clues + bottlenecks", List.of("term_max", "term_top", "term_narrow", "term_placements", "clues", "bottlenecks")),
            new Candidate("total cost", List.of("total_cost")),
            new Candidate("total cost + narrowness + max step", List.of("total_cost", "narrowness", "max_step")),
            new Candidate("placements + eliminations + max tier", List.of("placements", "eliminations", "max_tier")),
            new Candidate("top-3 + dep15 + empty", List.of("top3", "dep15", "empty")));

    public static void main(String[] args) throws IOException {
        Path data = Path.of(args.length > 0 ? args[0] : "analysis/data");
        Path out = Path.of(args.length > 1 ? args[1] : "analysis/out");
        new PuzzleAnalysis(data, out).run();
    }

    private final Path data;
    private final Path out;
    private final StringBuilder md = new StringBuilder();

    private Map<Long, Puzzle> puzzles;
    private List<Attempt> attempts;
    private List<Map<String, String>> abandoned;
    private Map<Long, PuzzleFeatures> features;

    PuzzleAnalysis(Path data, Path out) {
        this.data = data;
        this.out = out;
    }

    void run() throws IOException {
        load();
        md.append("# Puzzle analysis\n\nEngine ").append(PidokuEngine.VERSION).append(", data from `").append(data).append("`.\n");

        long start = System.nanoTime();
        features = new ConcurrentHashMap<>();
        puzzles.values().parallelStream().forEach(p ->
                features.put(p.id(), PuzzleFeatures.of(PuzzleFeatures.grid(p.givens(), p.size()), new PidokuRules(p.size()))));
        System.out.printf("Re-solved %d puzzles in %.1f s%n", puzzles.size(), (System.nanoTime() - start) / 1e9);
        writeFeatures();

        List<TimeModel.Solve> solves = cleanSolves();
        drift();
        fit(solves);
        bands(solves);
        techniques(solves);
        assists();
        stuck();
        generator();

        Files.createDirectories(out);
        Files.writeString(out.resolve("summary.md"), md);
        System.out.println("Wrote " + out.resolve("summary.md"));
    }

    // ---------------------------------------------------------------- loading

    private void load() throws IOException {
        puzzles = new LinkedHashMap<>();
        for (Map<String, String> r : Csv.read(data.resolve("puzzles.csv"))) {
            Map<String, Integer> uses = JSON.readValue(r.get("strategy_uses"), new TypeReference<>() {
            });
            Puzzle p = new Puzzle(l(r, "id"), r.get("source"), i(r, "size"), r.get("givens"), r.get("solution"),
                    i(r, "clue_count"), r.get("difficulty"), i(r, "score"), r.get("hardest_strategy"), uses,
                    r.get("engine_version"), r.get("daily_date"));
            puzzles.put(p.id(), p);
        }
        attempts = new ArrayList<>();
        for (Map<String, String> r : Csv.read(data.resolve("attempts.csv"))) {
            String progress = r.get("progress_values");
            attempts.add(new Attempt(l(r, "id"), l(r, "player_id"), l(r, "puzzle_id"), r.get("completed_at") != null,
                    nl(r, "elapsed_ms"), nl(r, "active_ms"), i(r, "mistakes"), i(r, "hints_used"), b(r, "late"),
                    b(r, "auto_notes_used"), r.get("last_hint_key"),
                    progress == null ? null : JSON.readValue(progress, int[].class)));
        }
        attempts.sort(Comparator.comparingLong(Attempt::id));
        Path abandonedFile = data.resolve("abandoned.csv");
        abandoned = Files.exists(abandonedFile) ? Csv.read(abandonedFile) : List.of();
        System.out.printf("Loaded %d puzzles, %d attempts, %d abandon events%n", puzzles.size(), attempts.size(), abandoned.size());
    }

    private static long l(Map<String, String> r, String k) {
        return Long.parseLong(r.get(k));
    }

    private static Long nl(Map<String, String> r, String k) {
        return r.get(k) == null ? null : Long.parseLong(r.get(k));
    }

    private static int i(Map<String, String> r, String k) {
        return Integer.parseInt(r.get(k));
    }

    private static boolean b(Map<String, String> r, String k) {
        String v = r.get(k);
        return "t".equals(v) || "true".equals(v);
    }

    // ---------------------------------------------------------------- data and cleaning

    /** First completion per player and puzzle, timed by the client's pause-aware timer, unassisted. */
    private List<TimeModel.Solve> cleanSolves() throws IOException {
        List<Attempt> completed = attempts.stream().filter(Attempt::completed).toList();
        Set<String> seen = new HashSet<>();
        List<Attempt> first = new ArrayList<>();
        for (Attempt a : completed) if (seen.add(a.player() + ":" + a.puzzle())) first.add(a);
        List<Attempt> timed = first.stream().filter(a -> a.activeMs() != null).toList();
        List<Attempt> noAutoNotes = timed.stream().filter(a -> !a.autoNotes()).toList();
        List<Attempt> noHints = noAutoNotes.stream().filter(a -> a.hintsUsed() == 0).toList();
        List<Attempt> kept = noHints.stream().filter(a -> {
            double s = a.activeMs() / 1000.0;
            return s >= MIN_SECONDS && s <= MAX_SECONDS;
        }).filter(a -> puzzles.containsKey(a.puzzle()) && features.get(a.puzzle()).solved).toList();

        md.append("\n## Data\n\nCheck these against the counts `export.sql` printed.\n\n");
        table(List.of("puzzles", "solves", "solves with active_ms", "puzzles solved", "players"), List.of(List.of(
                puzzles.size(), completed.size(), completed.stream().filter(a -> a.activeMs() != null).count(),
                completed.stream().map(Attempt::puzzle).distinct().count(),
                completed.stream().map(Attempt::player).distinct().count())));
        md.append("\nSolves used for the fit:\n\n");
        table(List.of("step", "solves left"), List.of(
                List.of("completed", completed.size()),
                List.of("first completion per player and puzzle (no replays)", first.size()),
                List.of("has active_ms (client's pause-aware timer)", timed.size()),
                List.of("no auto notes", noAutoNotes.size()),
                List.of("no hints", noHints.size()),
                List.of(String.format(Locale.ROOT, "%.0f s to %.0f h", MIN_SECONDS, MAX_SECONDS / 3600), kept.size())));
        long keptPuzzles = kept.stream().map(Attempt::puzzle).distinct().count();
        long keptPlayers = kept.stream().map(Attempt::player).distinct().count();
        md.append(String.format(Locale.ROOT, "%nFit data: **%d solves of %d puzzles by %d players**.%n", kept.size(), keptPuzzles, keptPlayers));

        List<List<?>> rows = new ArrayList<>();
        List<TimeModel.Solve> solves = new ArrayList<>();
        for (Attempt a : kept) {
            double logTime = Math.log(a.activeMs() / 1000.0);
            solves.add(new TimeModel.Solve(a.player(), a.puzzle(), logTime));
            Puzzle p = puzzles.get(a.puzzle());
            rows.add(List.of(a.id(), a.player(), a.puzzle(), p.difficulty(), a.activeMs(), a.elapsedMs(), a.mistakes(), a.late(), logTime));
        }
        Csv.write(out.resolve("solves.csv"), List.of("attempt_id", "player_id", "puzzle_id", "difficulty", "active_ms", "elapsed_ms", "mistakes", "late", "log_seconds"), rows);
        return solves;
    }

    private void writeFeatures() throws IOException {
        List<String> names = new ArrayList<>(features.values().iterator().next().values.keySet());
        List<String> header = new ArrayList<>(List.of("puzzle_id", "difficulty", "source", "engine_version", "stored_score", "solved", "hardest"));
        header.addAll(names);
        List<List<?>> rows = new ArrayList<>();
        for (Puzzle p : puzzles.values()) {
            PuzzleFeatures f = features.get(p.id());
            List<Object> row = new ArrayList<>(List.of(p.id(), p.difficulty(), p.source(), p.engineVersion(), p.score(), f.solved,
                    f.hardest == null ? "" : f.hardest.name()));
            for (String n : names) row.add(f.get(n));
            rows.add(row);
        }
        Csv.write(out.resolve("features.csv"), header, rows);
    }

    // ---------------------------------------------------------------- engine drift

    private void drift() {
        List<Puzzle> current = puzzles.values().stream().filter(p -> PidokuEngine.VERSION.equals(p.engineVersion())).toList();
        List<String> mismatches = new ArrayList<>();
        for (Puzzle p : current) {
            PuzzleFeatures f = features.get(p.id());
            String hardest = f.hardest == null ? null : f.hardest.name();
            if (!f.solved || f.score != p.score() || !p.hardest().equals(hardest)) {
                mismatches.add(String.format("%d (%s): stored %d %s, now %s %d %s", p.id(), p.difficulty(), p.score(), p.hardest(),
                        f.solved ? "solved" : "UNSOLVED", f.score, hardest));
            }
        }
        long unsolved = features.values().stream().filter(f -> !f.solved).count();
        md.append("\n## Engine drift\n\n");
        md.append(String.format("%d puzzles were made by this engine version (%s); %d re-solve to a different score or hardest strategy.",
                current.size(), PidokuEngine.VERSION, mismatches.size()));
        if (!mismatches.isEmpty()) {
            md.append(" **The engine no longer reproduces stored puzzles; look at this before trusting the rest.**\n\n");
            for (String m : mismatches.subList(0, Math.min(10, mismatches.size()))) md.append("- ").append(m).append('\n');
        } else {
            md.append('\n');
        }
        if (unsolved > 0) md.append(String.format("%n%d puzzles (any version) don't solve with the current strategies.%n", unsolved));
        Map<String, Long> byVersion = puzzles.values().stream().collect(Collectors.groupingBy(Puzzle::engineVersion, TreeMap::new, Collectors.counting()));
        md.append("\nPuzzles by engine version: ").append(byVersion).append('\n');
    }

    // ---------------------------------------------------------------- does the score predict time?

    private Function<Long, double[]> featureFn(List<String> names) {
        return id -> {
            PuzzleFeatures f = features.get(id);
            double[] x = new double[names.size()];
            for (int j = 0; j < x.length; j++) x[j] = f.get(names.get(j));
            return x;
        };
    }

    private void fit(List<TimeModel.Solve> solves) throws IOException {
        md.append("\n## Does the score predict solve time?\n\n");
        long puzzleCount = solves.stream().map(TimeModel.Solve::puzzle).distinct().count();
        if (solves.size() < 10 || puzzleCount < 5) {
            md.append("Too little data to fit (needs at least 10 solves of 5 puzzles).\n");
            return;
        }
        md.append("Each model predicts `log(active time) = player effect + f(puzzle)`. Error is leave-one-puzzle-out: ")
                .append("every puzzle is predicted by a fit that never saw it. ±% is the typical miss (exp(RMSE) - 1).\n\n");
        List<List<?>> rows = new ArrayList<>();
        Map<String, Double> rmse = new LinkedHashMap<>();
        for (Candidate c : CANDIDATES) {
            double[] errors = TimeModel.crossValidate(solves, featureFn(c.features()), LAMBDA);
            double r = TimeModel.rmse(errors);
            rmse.put(c.name(), r);
            TimeModel.Fit full = TimeModel.fit(solves, featureFn(c.features()), LAMBDA);
            rows.add(List.of(c.name(), r, pct(Math.exp(r) - 1), coefficients(c.features(), full.coef())));
        }
        double base = rmse.get("current score");
        rows.sort(Comparator.comparingDouble(row -> (Double) row.get(1)));
        table(List.of("model", "CV RMSE (log)", "± typical miss", "fit on all data"), rows.stream()
                .map(row -> List.of(row.get(0), fmt((Double) row.get(1)), row.get(2), row.get(3))).toList());
        Csv.write(out.resolve("models.csv"), List.of("model", "cv_rmse_log", "typical_miss", "coefficients"), rows);

        String best = (String) rows.getFirst().getFirst();
        double bestRmse = (Double) rows.getFirst().get(1);
        boolean enough = solves.size() >= ENOUGH_SOLVES && puzzleCount >= ENOUGH_PUZZLES;
        boolean better = bestRmse < base * 0.95;
        md.append(String.format(Locale.ROOT, "%nPlayers-only error %.3f, current score %.3f, best (%s) %.3f.%n",
                rmse.get("players only (no puzzle info)"), base, best, bestRmse));
        md.append("\n**Verdict:** ");
        if (!enough) {
            md.append(String.format("not enough data for a change yet (%d solves of %d puzzles; ROADMAP wants %d+ of %d+). Keep the formula.%n",
                    solves.size(), puzzleCount, ENOUGH_SOLVES, ENOUGH_PUZZLES));
        } else if (!better || best.equals("current score")) {
            md.append("no model beats the current score by 5% or more. Keep the formula.\n");
        } else {
            md.append(String.format("**%s** beats the current score by %.0f%%. Worth proposing as new weights.%n", best, 100 * (1 - bestRmse / base)));
        }
        md.append("\nEach row's coefficients are on log time, in the feature's own units: +0.010 per score point means 1% slower per point.\n");
    }

    private static String coefficients(List<String> names, double[] coef) {
        if (names.isEmpty()) return "";
        List<String> parts = new ArrayList<>();
        for (int j = 0; j < names.size(); j++) parts.add(String.format(Locale.ROOT, "%s %+.4f", names.get(j), coef[j + 1]));
        return String.join(", ", parts);
    }

    // ---------------------------------------------------------------- difficulty bands

    private void bands(List<TimeModel.Solve> solves) throws IOException {
        md.append("\n## Difficulty bands\n\n");
        if (solves.isEmpty()) {
            md.append("No solves.\n");
            return;
        }
        TimeModel.Effects effects = TimeModel.effects(solves);
        md.append("A puzzle's typical time is what an average player would take, from `log(time) = mean + player + puzzle` ")
                .append("(both effects shrunk toward 0, so a puzzle with one solve stays near its band).\n\n");

        Map<String, List<Long>> byDifficulty = new LinkedHashMap<>();
        for (String d : DIFFICULTIES) byDifficulty.put(d, new ArrayList<>());
        for (Long id : effects.puzzles().keySet()) byDifficulty.get(puzzles.get(id).difficulty()).add(id);

        List<List<?>> rows = new ArrayList<>();
        Map<String, Double> medianEffect = new HashMap<>();
        for (Map.Entry<String, List<Long>> e : byDifficulty.entrySet()) {
            List<Long> ids = e.getValue();
            if (ids.isEmpty()) continue;
            double[] q = ids.stream().mapToDouble(id -> effects.puzzles().get(id)).toArray();
            double[] minutes = ids.stream().mapToDouble(id -> Math.exp(effects.mean() + effects.puzzles().get(id)) / 60).toArray();
            int[] scores = ids.stream().mapToInt(id -> puzzles.get(id).score()).toArray();
            int n = ids.stream().mapToInt(id -> effects.solvesPerPuzzle().get(id)).sum();
            medianEffect.put(e.getKey(), Stats.median(q));
            rows.add(List.of(e.getKey(), ids.size(), n, fmt(Stats.median(minutes)),
                    fmt(Stats.quantile(minutes, 0.1)) + " – " + fmt(Stats.quantile(minutes, 0.9)),
                    Arrays.stream(scores).min().orElse(0) + " – " + Arrays.stream(scores).max().orElse(0)));
        }
        table(List.of("difficulty", "puzzles", "solves", "typical min (median)", "p10 – p90", "score range"), rows);

        // How much neighboring bands overlap.
        List<String> present = DIFFICULTIES.stream().filter(medianEffect::containsKey).toList();
        md.append('\n');
        for (int k = 0; k + 1 < present.size(); k++) {
            String lo = present.get(k), hi = present.get(k + 1);
            long slower = byDifficulty.get(lo).stream().filter(id -> effects.puzzles().get(id) > medianEffect.get(hi)).count();
            md.append(String.format("- %d of %d %s puzzles played slower than the median %s puzzle.%n", slower, byDifficulty.get(lo).size(), lo, hi));
        }

        // Same-day dailies out of order.
        Map<String, Map<String, Long>> dailies = new TreeMap<>();
        for (Long id : effects.puzzles().keySet()) {
            Puzzle p = puzzles.get(id);
            if (p.dailyDate() != null) dailies.computeIfAbsent(p.dailyDate(), k -> new TreeMap<>()).put(p.difficulty(), id);
        }
        List<String> violations = new ArrayList<>();
        int compared = 0;
        for (Map.Entry<String, Map<String, Long>> day : dailies.entrySet()) {
            List<Long> ordered = DIFFICULTIES.stream().filter(day.getValue()::containsKey).map(day.getValue()::get).toList();
            for (int k = 0; k + 1 < ordered.size(); k++) {
                compared++;
                Puzzle a = puzzles.get(ordered.get(k)), b = puzzles.get(ordered.get(k + 1));
                double ea = effects.puzzles().get(a.id()), eb = effects.puzzles().get(b.id());
                if (ea > eb) {
                    violations.add(String.format(Locale.ROOT, "%s: %s (score %d, %d solves, %.1f min) played slower than %s (score %d, %d solves, %.1f min)",
                            day.getKey(), a.difficulty(), a.score(), effects.solvesPerPuzzle().get(a.id()), Math.exp(effects.mean() + ea) / 60,
                            b.difficulty(), b.score(), effects.solvesPerPuzzle().get(b.id()), Math.exp(effects.mean() + eb) / 60));
                }
            }
        }
        md.append(String.format("%nSame-day dailies: %d of %d neighboring pairs played in the wrong order.%n", violations.size(), compared));
        for (String v : violations) md.append("- ").append(v).append('\n');

        // Rank agreement on puzzles with enough solves to have a real effect.
        List<Long> multi = effects.puzzles().keySet().stream().filter(id -> effects.solvesPerPuzzle().get(id) >= 2).toList();
        if (multi.size() >= 5) {
            double rho = Stats.spearman(multi.stream().mapToDouble(id -> puzzles.get(id).score()).toArray(),
                    multi.stream().mapToDouble(id -> effects.puzzles().get(id)).toArray());
            md.append(String.format(Locale.ROOT, "%nSpearman between stored score and puzzle effect, %d puzzles with 2+ solves: **%.2f**.%n", multi.size(), rho));
        }

        List<List<?>> rowsOut = new ArrayList<>();
        for (Long id : effects.puzzles().keySet()) {
            Puzzle p = puzzles.get(id);
            double q = effects.puzzles().get(id);
            rowsOut.add(List.of(id, p.difficulty(), p.dailyDate() == null ? "" : p.dailyDate(), effects.solvesPerPuzzle().get(id), p.score(),
                    features.get(id).score, q, Math.exp(effects.mean() + q) / 60));
        }
        rowsOut.sort(Comparator.comparingLong(row -> (Long) row.getFirst()));
        Csv.write(out.resolve("puzzle_effects.csv"), List.of("puzzle_id", "difficulty", "daily_date", "solves", "stored_score", "rescored", "effect", "typical_minutes"), rowsOut);
    }

    // ---------------------------------------------------------------- per-technique cost

    private void techniques(List<TimeModel.Solve> solves) throws IOException {
        md.append("\n## Technique costs\n\n");
        Set<Long> ids = solves.stream().map(TimeModel.Solve::puzzle).collect(Collectors.toSet());
        List<StrategyEnum> used = new ArrayList<>();
        for (StrategyEnum s : StrategyEnum.values()) {
            long puzzlesUsing = ids.stream().filter(id -> features.get(id).get("uses_" + s.name()) > 0).count();
            if (puzzlesUsing >= 3 && puzzlesUsing < ids.size()) used.add(s);
        }
        if (used.isEmpty() || solves.size() < 10) {
            md.append("Too little data.\n");
            return;
        }
        // Placements as a control: a technique's coefficient is extra time per use beyond the
        // cell it fills. Singles that every puzzle uses lots of are mostly covered by it.
        List<String> names = new ArrayList<>(List.of("placements"));
        used.forEach(s -> names.add("uses_" + s.name()));
        Function<Long, double[]> fn = featureFn(names);
        double[] coef = TimeModel.fit(solves, fn, TECHNIQUE_LAMBDA).coef();

        // Bootstrap over puzzles: resample puzzles with their solves, relabeled so duplicates stay apart.
        Map<Long, List<TimeModel.Solve>> byPuzzle = solves.stream().collect(Collectors.groupingBy(TimeModel.Solve::puzzle));
        List<Long> puzzleIds = new ArrayList<>(byPuzzle.keySet());
        puzzleIds.sort(null);
        Random random = new Random(1);
        double[][] samples = new double[BOOTSTRAPS][];
        for (int b = 0; b < BOOTSTRAPS; b++) {
            List<TimeModel.Solve> sample = new ArrayList<>();
            Map<Long, Long> original = new HashMap<>();
            for (long k = 0; k < puzzleIds.size(); k++) {
                long id = puzzleIds.get(random.nextInt(puzzleIds.size()));
                original.put(k, id);
                for (TimeModel.Solve s : byPuzzle.get(id)) sample.add(new TimeModel.Solve(s.player(), k, s.logTime()));
            }
            samples[b] = TimeModel.fit(sample, k -> fn.apply(original.get(k)), TECHNIQUE_LAMBDA).coef();
        }

        md.append("Extra time per use of each technique, beyond the placement it leads to, from `log(time) = player + placements + uses per technique` ")
                .append("(ridge, so small samples are pulled toward 0). 90% bootstrap interval over puzzles. ")
                .append("Compare the order with the engine's costs: a cheap technique that costs players more than a dearer one is a candidate to re-cost.\n\n");
        List<List<?>> rows = new ArrayList<>();
        for (int j = 0; j < names.size(); j++) {
            final int col = j + 1;
            double[] dist = Arrays.stream(samples).mapToDouble(c -> c[col]).toArray();
            String name = names.get(j);
            String strategy = name.startsWith("uses_") ? name.substring(5) : name;
            String cost = name.startsWith("uses_") ? fmt(StrategyEnum.valueOf(strategy).getCost()) : "";
            long using = ids.stream().filter(id -> features.get(id).get(name) > 0).count();
            rows.add(List.of(strategy, cost, using, change(Math.exp(coef[col]) - 1),
                    change(Math.exp(Stats.quantile(dist, 0.05)) - 1) + " to " + change(Math.exp(Stats.quantile(dist, 0.95)) - 1)));
        }
        table(List.of("technique", "engine cost", "puzzles using it", "time per use", "90% interval"), rows);
        Csv.write(out.resolve("techniques.csv"), List.of("technique", "engine_cost", "puzzles", "time_per_use", "interval_90"), rows);
    }

    // ---------------------------------------------------------------- mistakes, hints, auto notes

    private void assists() {
        md.append("\n## Mistakes, hints and auto notes\n\nFirst completion per player and puzzle, all of them (before the fit's filters).\n\n");
        Set<String> seen = new HashSet<>();
        Map<String, List<Attempt>> byDifficulty = new LinkedHashMap<>();
        for (String d : DIFFICULTIES) byDifficulty.put(d, new ArrayList<>());
        for (Attempt a : attempts) {
            if (a.completed() && puzzles.containsKey(a.puzzle()) && seen.add(a.player() + ":" + a.puzzle())) {
                byDifficulty.get(puzzles.get(a.puzzle()).difficulty()).add(a);
            }
        }
        List<List<?>> rows = new ArrayList<>();
        for (Map.Entry<String, List<Attempt>> e : byDifficulty.entrySet()) {
            List<Attempt> as = e.getValue();
            if (as.isEmpty()) continue;
            rows.add(List.of(e.getKey(), as.size(),
                    fmt(as.stream().mapToInt(Attempt::mistakes).average().orElse(0)),
                    pct(as.stream().filter(a -> a.mistakes() == 0).count() / (double) as.size()),
                    pct(as.stream().filter(a -> a.hintsUsed() > 0).count() / (double) as.size()),
                    fmt(as.stream().mapToInt(Attempt::hintsUsed).average().orElse(0)),
                    pct(as.stream().filter(Attempt::autoNotes).count() / (double) as.size())));
        }
        table(List.of("difficulty", "solves", "mean mistakes", "no mistakes", "used hints", "mean hint steps", "auto notes"), rows);

        // last_hint's key starts with the strategy: "NAKED_PAIR:...". Only the last hint of an attempt is kept.
        Map<String, Map<String, Integer>> hinted = new TreeMap<>();
        for (Attempt a : attempts) {
            if (a.lastHintKey() == null || !puzzles.containsKey(a.puzzle())) continue;
            int colon = a.lastHintKey().indexOf(':');
            String strategy = colon < 0 ? a.lastHintKey() : a.lastHintKey().substring(0, colon);
            hinted.computeIfAbsent(strategy, k -> new TreeMap<>()).merge(puzzles.get(a.puzzle()).difficulty(), 1, Integer::sum);
        }
        if (!hinted.isEmpty()) {
            md.append("\nThe technique of each attempt's last hint (all attempts, finished or not):\n\n");
            tally(hinted);
        }
    }

    // ---------------------------------------------------------------- where players get stuck

    private void stuck() throws IOException {
        md.append("\n## Where players stop\n\n");
        // Completion by player and puzzle.
        Map<String, Set<String>> started = new LinkedHashMap<>();
        Map<String, Set<String>> finished = new LinkedHashMap<>();
        for (Attempt a : attempts) {
            Puzzle p = puzzles.get(a.puzzle());
            if (p == null) continue;
            String pair = a.player() + ":" + a.puzzle();
            started.computeIfAbsent(p.difficulty(), k -> new HashSet<>()).add(pair);
            if (a.completed()) finished.computeIfAbsent(p.difficulty(), k -> new HashSet<>()).add(pair);
        }
        Map<String, Set<String>> abandonedPairs = new HashMap<>();
        for (Map<String, String> e : abandoned) {
            if (e.get("puzzle_id") == null) continue;
            Puzzle p = puzzles.get(Long.parseLong(e.get("puzzle_id")));
            if (p != null) abandonedPairs.computeIfAbsent(p.difficulty(), k -> new HashSet<>()).add(e.get("player_id") + ":" + p.id());
        }
        List<List<?>> rows = new ArrayList<>();
        for (String d : DIFFICULTIES) {
            Set<String> s = started.getOrDefault(d, Set.of());
            if (s.isEmpty()) continue;
            Set<String> f = finished.getOrDefault(d, Set.of());
            Set<String> left = abandonedPairs.getOrDefault(d, Set.of());
            long cameBack = left.stream().filter(f::contains).count();
            rows.add(List.of(d, s.size(), pct(f.size() / (double) s.size()), left.size(), left.isEmpty() ? "" : pct(cameBack / (double) left.size())));
        }
        md.append("Per player and puzzle. \"Left\" means they had an abandon event (left the puzzle unfinished at least once).\n\n");
        table(List.of("difficulty", "started", "finished", "left at least once", "of those, finished later"), rows);

        // The move the solver would make next on each unfinished board.
        Map<String, Map<String, Integer>> next = new TreeMap<>();
        List<List<?>> out = new ArrayList<>();
        int withSingles = 0, total = 0;
        for (Attempt a : attempts) {
            if (a.completed() || a.progressValues() == null) continue;
            Puzzle p = puzzles.get(a.puzzle());
            if (p == null) continue;
            int size = p.size();
            int[][] board = PuzzleFeatures.grid(p.givens(), size);
            int wrong = 0, filled = 0;
            for (int c = 0; c < a.progressValues().length && c < size * size; c++) {
                int v = a.progressValues()[c];
                int r = c / size, col = c % size;
                if (board[r][col] != 0 || v == 0) continue;
                if (v == p.solution().charAt(c) - '0') {
                    board[r][col] = v;
                    filled++;
                } else {
                    wrong++;
                }
            }
            int empty = 0;
            for (int[] row : board) for (int v : row) if (v == 0) empty++;
            if (empty == 0) continue;
            Optional<HumanPidokuSolver.NextMove> move = HumanPidokuSolver.nextMove(SolverSearchState.from(new PidokuRules(size), board));
            String strategy = move.map(m -> m.strategy().name()).orElse("(none: needs guessing)");
            int options = move.map(HumanPidokuSolver.NextMove::options).orElse(0);
            total++;
            if (options > 0) withSingles++;
            next.computeIfAbsent(strategy, k -> new TreeMap<>()).merge(p.difficulty(), 1, Integer::sum);
            out.add(List.of(a.id(), a.player(), p.id(), p.difficulty(), filled, wrong, empty, strategy, options));
        }
        Csv.write(this.out.resolve("stuck.csv"), List.of("attempt_id", "player_id", "puzzle_id", "difficulty", "correct_filled", "wrong", "empty", "next_move", "singles_available"), out);
        if (total == 0) {
            md.append("\nNo unfinished attempts with a saved board.\n");
            return;
        }
        md.append(String.format("%nThe solver's next move on the %d unfinished boards (the player's correct digits only; some may still be in progress). "
                + "On %d of them a single was available, so the player either missed it or just stopped.%n%n", total, withSingles));
        tally(next);
    }

    // ---------------------------------------------------------------- what the generator makes

    private void generator() {
        md.append("\n## Generator output (engine ").append(PidokuEngine.VERSION).append(")\n\n");
        List<Puzzle> current = puzzles.values().stream().filter(p -> PidokuEngine.VERSION.equals(p.engineVersion())).toList();
        if (current.isEmpty()) {
            md.append("No puzzles from this engine version.\n");
            return;
        }
        List<List<?>> rows = new ArrayList<>();
        Map<String, Map<String, Integer>> usage = new TreeMap<>();
        Map<String, Integer> perDifficulty = new LinkedHashMap<>();
        for (String d : DIFFICULTIES) {
            List<Puzzle> ps = current.stream().filter(p -> p.difficulty().equals(d)).toList();
            if (ps.isEmpty()) continue;
            perDifficulty.put(d, ps.size());
            double[] scores = ps.stream().mapToDouble(Puzzle::score).toArray();
            double[] clues = ps.stream().mapToDouble(Puzzle::clues).toArray();
            DifficultyProfile profile = profile(d);
            long nearMin = ps.stream().filter(p -> p.score() <= profile.minScore + 2).count();
            long nearMax = ps.stream().filter(p -> p.score() >= profile.maxScore - 2).count();
            long cluesAtLimit = ps.stream().filter(p -> p.clues() == profile.minClues || p.clues() == profile.maxClues).count();
            long capped = ps.stream().filter(p -> profile.maxStrategyUses.entrySet().stream()
                    .anyMatch(e -> p.strategyUses().getOrDefault(e.getKey().name(), 0) >= e.getValue())).count();
            Map<String, Long> hardest = ps.stream().collect(Collectors.groupingBy(Puzzle::hardest, Collectors.counting()));
            String topHardest = hardest.entrySet().stream().sorted(Map.Entry.<String, Long>comparingByValue().reversed()).limit(3)
                    .map(e -> e.getKey() + " " + pct(e.getValue() / (double) ps.size())).collect(Collectors.joining(", "));
            rows.add(List.of(d, ps.size(), range(profile.minScore, profile.maxScore),
                    String.format(Locale.ROOT, "%.0f / %.0f / %.0f / %.0f / %.0f", Stats.quantile(scores, 0), Stats.quantile(scores, 0.1),
                            Stats.median(scores), Stats.quantile(scores, 0.9), Stats.quantile(scores, 1)),
                    String.format(Locale.ROOT, "%.0f–%.0f (%s)", Stats.quantile(clues, 0), Stats.quantile(clues, 1), range(profile.minClues, profile.maxClues)),
                    pct(nearMin / (double) ps.size()) + " / " + pct(nearMax / (double) ps.size()),
                    pct(cluesAtLimit / (double) ps.size()), pct(capped / (double) ps.size()), topHardest));
            for (Puzzle p : ps) {
                for (Map.Entry<String, Integer> e : p.strategyUses().entrySet()) {
                    if (e.getValue() > 0) usage.computeIfAbsent(e.getKey(), k -> new TreeMap<>()).merge(d, 1, Integer::sum);
                }
            }
        }
        table(List.of("difficulty", "puzzles", "profile score", "score min / p10 / median / p90 / max", "clues (profile)",
                "score within 2 of min / max", "clues at a limit", "a strategy at its use cap", "hardest strategy"), rows);

        md.append("\nShare of puzzles that use each technique at least once:\n\n");
        List<String> header = new ArrayList<>(List.of("technique", "cost"));
        header.addAll(perDifficulty.keySet());
        List<List<?>> useRows = new ArrayList<>();
        for (StrategyEnum s : StrategyEnum.values()) {
            List<Object> row = new ArrayList<>(List.of(s.name(), fmt(s.getCost())));
            for (String d : perDifficulty.keySet()) {
                int n = usage.getOrDefault(s.name(), Map.of()).getOrDefault(d, 0);
                row.add(n == 0 ? "–" : pct(n / (double) perDifficulty.get(d)));
            }
            useRows.add(row);
        }
        table(header, useRows);
    }

    /** A profile's limits; Fiendish leaves some open with MIN_VALUE / MAX_VALUE. */
    private static String range(int min, int max) {
        if (max == Integer.MAX_VALUE) return min + "+";
        if (min == Integer.MIN_VALUE) return "≤" + max;
        return min + "–" + max;
    }

    private static DifficultyProfile profile(String difficulty) {
        return switch (difficulty) {
            case "TRIVIAL" -> DifficultyProfile.trivial();
            case "EASY" -> DifficultyProfile.easy();
            case "MEDIUM" -> DifficultyProfile.medium();
            case "HARD" -> DifficultyProfile.hard();
            case "EXPERT" -> DifficultyProfile.expert();
            case "FIENDISH" -> DifficultyProfile.fiendish();
            default -> throw new IllegalArgumentException("Unknown difficulty " + difficulty);
        };
    }

    // ---------------------------------------------------------------- formatting

    /** A strategy × difficulty count table. */
    private void tally(Map<String, Map<String, Integer>> counts) {
        List<String> columns = DIFFICULTIES.stream().filter(d -> counts.values().stream().anyMatch(m -> m.containsKey(d))).toList();
        List<String> header = new ArrayList<>(List.of("technique"));
        header.addAll(columns);
        header.add("total");
        List<List<?>> rows = new ArrayList<>();
        for (Map.Entry<String, Map<String, Integer>> e : counts.entrySet()) {
            List<Object> row = new ArrayList<>(List.of(e.getKey()));
            for (String d : columns) row.add(e.getValue().getOrDefault(d, 0));
            row.add(e.getValue().values().stream().mapToInt(Integer::intValue).sum());
            rows.add(row);
        }
        rows.sort(Comparator.comparingInt(row -> -(Integer) row.getLast()));
        table(header, rows);
    }

    private void table(List<String> header, List<? extends List<?>> rows) {
        md.append("| ").append(String.join(" | ", header)).append(" |\n|");
        md.append(" --- |".repeat(header.size())).append('\n');
        for (List<?> row : rows) {
            md.append("| ").append(row.stream().map(v -> v instanceof Double d ? fmt(d) : String.valueOf(v)).collect(Collectors.joining(" | "))).append(" |\n");
        }
    }

    private static String fmt(double v) {
        return String.format(Locale.ROOT, Math.abs(v) >= 100 ? "%.0f" : "%.3g", v);
    }

    /** A share: 0.3 is "30%". */
    private static String pct(double fraction) {
        return String.format(Locale.ROOT, "%.0f%%", 100 * fraction);
    }

    /** A change: 0.3 is "+30%", -0.1 is "-10%". */
    private static String change(double fraction) {
        return String.format(Locale.ROOT, "%+.0f%%", 100 * fraction);
    }
}
