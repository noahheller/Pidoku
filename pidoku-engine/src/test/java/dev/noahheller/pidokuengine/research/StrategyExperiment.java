package dev.noahheller.pidokuengine.research;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.calibration.Csv;
import dev.noahheller.pidokuengine.generation.PidokuBacktrackSolver;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.SplittableRandom;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Tries the candidate strategies on puzzles the game's solver can't finish.
 *
 * <pre>./gradlew :pidoku-engine:strategyExperiment [--args="&lt;seeds&gt; &lt;data dir&gt; &lt;out dir&gt;"]</pre>
 *
 * Builds minimal puzzles (clues removed while the solution stays unique, nothing else), finds the
 * ones the registered strategies stall on, and solves those again with the candidates added:
 * which ones finish, which strategy each needed, and what promoting the candidates would change
 * in the prod puzzles (from analysis/export.sql) if they're there. Writes strategies.md and
 * strategy-examples.txt.
 */
public final class StrategyExperiment {

    static final int SIZE = 9;
    static final PidokuRules RULES = new PidokuRules(SIZE);
    static final int EXAMPLES_PER_STRATEGY = 3;

    public static void main(String[] args) throws IOException {
        int seeds = args.length > 0 ? Integer.parseInt(args[0]) : 1000;
        Path data = Path.of(args.length > 1 ? args[1] : "analysis/data");
        Path out = Path.of(args.length > 2 ? args[2] : "analysis/out");
        new StrategyExperiment().run(seeds, data, out);
    }

    private final StringBuilder md = new StringBuilder();
    private final ExtendedSolver base = new ExtendedSolver(RULES, CandidateStrategies.base());
    private final ExtendedSolver full = new ExtendedSolver(RULES, CandidateStrategies.all());

    void run(int seeds, Path data, Path out) throws IOException {
        long t0 = System.nanoTime();
        List<int[][]> pool = IntStream.rangeClosed(1, seeds).parallel().mapToObj(StrategyExperiment::minimalPuzzle).toList();
        System.out.printf("Built %d minimal puzzles in %.1f s%n", pool.size(), secondsSince(t0));

        List<ExtendedSolver.Result> baseResults = pool.parallelStream().map(base::solve).toList();
        List<Integer> stuck = IntStream.range(0, pool.size()).filter(i -> !baseResults.get(i).solved()).boxed().toList();
        long t1 = System.nanoTime();
        List<ExtendedSolver.Result> fullResults = pool.parallelStream().map(full::solve).toList();
        System.out.printf("Solved them with every candidate in %.1f s%n", secondsSince(t1));
        int stuckSolved = (int) stuck.stream().filter(i -> fullResults.get(i).solved()).count();

        md.append("# Candidate strategies\n\n");
        md.append(String.format(Locale.ROOT, "%d minimal puzzles (seeds 1..%d: clues removed while the solution stays unique). ", pool.size(), seeds));
        md.append(String.format(Locale.ROOT, "Today's strategies solve **%d (%s)**; **%d stall**. With every candidate added, **%d of those %d solve** and %d still stall.%n",
                pool.size() - stuck.size(), pct(pool.size() - stuck.size(), pool.size()), stuck.size(), stuckSolved, stuck.size(), stuck.size() - stuckSolved));

        perStrategy(pool, stuck, fullResults);
        chains(stuck, fullResults);
        hardest(baseResults, fullResults);
        prod(data);
        examples(pool, stuck, fullResults, out);

        Files.createDirectories(out);
        Files.writeString(out.resolve("strategies.md"), md);
        System.out.printf("Wrote %s in %.1f s total%n", out.resolve("strategies.md"), secondsSince(t0));
    }

    /** Clues removed in a random order while the solution stays unique (the headroom experiment's rule). */
    static int[][] minimalPuzzle(int seed) {
        PidokuBacktrackSolver backtracker = new PidokuBacktrackSolver(RULES);
        int[][] puzzle = backtracker.solve(new int[SIZE][SIZE], new SplittableRandom(seed)).getSolution();
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < SIZE * SIZE; i++) order.add(i);
        Collections.shuffle(order, new Random(seed));
        for (int index : order) {
            int r = index / SIZE, c = index % SIZE, saved = puzzle[r][c];
            puzzle[r][c] = 0;
            if (backtracker.countSolutions(puzzle) != 1) puzzle[r][c] = saved;
        }
        return puzzle;
    }

    // ---------------------------------------------------------------- per strategy

    private void perStrategy(List<int[][]> pool, List<Integer> stuck, List<ExtendedSolver.Result> full) {
        md.append("\n## Each candidate on the stalled puzzles\n\n");
        md.append("- **fires in**: stalled puzzles where the solver used it at least once (it only gets a turn when everything cheaper fails).\n");
        md.append("- **hardest step in**: stalled puzzles where it was the most expensive step.\n");
        md.append("- **alone**: stalled puzzles solved by today's strategies plus only this one.\n");
        md.append("- **ladder**: stalled puzzles solved by today's strategies plus this one and every cheaper candidate.\n");
        md.append("- **needed for**: stalled puzzles that solve with every candidate but not with every candidate except this one ")
                .append("(AIC catches most of what the others do, so this is low for all but AIC).\n\n");
        Map<String, Integer> solvedWithout = new LinkedHashMap<>();
        Map<String, Integer> alone = new LinkedHashMap<>();
        Map<String, Integer> ladder = new LinkedHashMap<>();
        List<CandidateStrategies.Entry> cumulative = new ArrayList<>(CandidateStrategies.base());
        for (CandidateStrategies.Entry c : CandidateStrategies.candidates()) {
            long t = System.nanoTime();
            ExtendedSolver without = new ExtendedSolver(RULES, CandidateStrategies.without(c.name()));
            solvedWithout.put(c.name(), (int) stuck.parallelStream()
                    .filter(i -> full.get(i).solved() && !without.solve(pool.get(i)).solved()).count());
            List<CandidateStrategies.Entry> withOnly = new ArrayList<>(CandidateStrategies.base());
            withOnly.add(c);
            ExtendedSolver only = new ExtendedSolver(RULES, withOnly);
            alone.put(c.name(), (int) stuck.parallelStream().filter(i -> only.solve(pool.get(i)).solved()).count());
            cumulative.add(c);
            ExtendedSolver upTo = new ExtendedSolver(RULES, List.copyOf(cumulative));
            ladder.put(c.name(), (int) stuck.parallelStream().filter(i -> upTo.solve(pool.get(i)).solved()).count());
            System.out.printf("  %s: alone %d, ladder %d, needed for %d (%.1f s)%n", c.name(), alone.get(c.name()),
                    ladder.get(c.name()), solvedWithout.get(c.name()), secondsSince(t));
        }
        List<List<?>> rows = new ArrayList<>();
        for (CandidateStrategies.Entry c : CandidateStrategies.candidates()) {
            int firesIn = 0, uses = 0, hardestIn = 0;
            for (int i : stuck) {
                ExtendedSolver.Result r = full.get(i);
                long n = r.steps().stream().filter(s -> s.entry().name().equals(c.name())).count();
                if (n > 0) firesIn++;
                uses += (int) n;
                if (r.solved() && r.hardestName().equals(c.name())) hardestIn++;
            }
            rows.add(List.of(c.name(), fmt(c.cost()), firesIn, uses, hardestIn, alone.get(c.name()), ladder.get(c.name()),
                    solvedWithout.get(c.name())));
        }
        md.append(String.format(Locale.ROOT, "Out of %d stalled puzzles.%n%n", stuck.size()));
        table(List.of("candidate", "provisional cost", "fires in", "uses", "hardest step in", "alone", "ladder", "needed for"), rows);
    }

    // ---------------------------------------------------------------- chains

    private void chains(List<Integer> stuck, List<ExtendedSolver.Result> full) {
        md.append("\n## Chains\n\nLinks per chain step on the stalled puzzles (shortest chain the solver found), and how many used a twin link ")
                .append("(three spots left for two 1s or 5s) or a doubled digit at all.\n\n");
        Map<String, Map<Integer, Integer>> lengths = new TreeMap<>();
        Map<String, int[]> flags = new TreeMap<>();
        for (int i : stuck) {
            for (ExtendedSolver.Step s : full.get(i).steps()) {
                if (s.links() == 0) continue;
                lengths.computeIfAbsent(s.entry().name(), k -> new TreeMap<>()).merge(s.links(), 1, Integer::sum);
                int[] f = flags.computeIfAbsent(s.entry().name(), k -> new int[3]);
                f[0]++;
                if (s.twinLink()) f[1]++;
                if (involvesDoubled(s)) f[2]++;
            }
        }
        List<List<?>> rows = new ArrayList<>();
        for (Map.Entry<String, Map<Integer, Integer>> e : lengths.entrySet()) {
            int[] f = flags.get(e.getKey());
            String hist = e.getValue().entrySet().stream().map(x -> x.getKey() + " links: " + x.getValue()).collect(Collectors.joining(", "));
            rows.add(List.of(e.getKey(), f[0], hist, f[1], f[2]));
        }
        table(List.of("chain", "steps", "lengths", "used a twin link", "involved 1 or 5"), rows);
    }

    private static boolean involvesDoubled(ExtendedSolver.Step s) {
        return s.move().getReason() != null && s.move().getReason().digits().stream().anyMatch(d -> RULES.getDigitFrequency(d) > 1);
    }

    // ---------------------------------------------------------------- hardest step, before and after

    private void hardest(List<ExtendedSolver.Result> base, List<ExtendedSolver.Result> full) {
        md.append("\n## Hardest step of every minimal puzzle, today and with the candidates\n\n");
        Map<String, Integer> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
        for (int i = 0; i < base.size(); i++) {
            before.merge(base.get(i).solved() ? base.get(i).hardestName() : "(stalls)", 1, Integer::sum);
            after.merge(full.get(i).solved() ? full.get(i).hardestName() : "(stalls)", 1, Integer::sum);
        }
        List<String> names = new ArrayList<>();
        for (CandidateStrategies.Entry e : CandidateStrategies.all()) names.add(e.name());
        names.add("(stalls)");
        List<List<?>> rows = new ArrayList<>();
        for (String n : names) {
            int b = before.getOrDefault(n, 0), a = after.getOrDefault(n, 0);
            if (b == 0 && a == 0) continue;
            rows.add(List.of(n, b, a));
        }
        table(List.of("hardest step", "today", "with candidates"), rows);
        int changed = 0;
        for (int i = 0; i < base.size(); i++) {
            if (base.get(i).solved() && !base.get(i).hardestName().equals(full.get(i).hardestName())) changed++;
        }
        md.append(String.format(Locale.ROOT, "%nOf the puzzles today's strategies already solve, %d change their hardest step "
                + "(a cheaper candidate gets there first).%n", changed));
    }

    // ---------------------------------------------------------------- prod puzzles

    private void prod(Path data) throws IOException {
        Path file = data.resolve("puzzles.csv");
        md.append("\n## Prod puzzles if every candidate were registered\n\n");
        if (!Files.exists(file)) {
            md.append("No export at ").append(file).append(".\n");
            return;
        }
        List<Map<String, String>> rows = Csv.read(file);
        record Change(String difficulty, int before, int after, String hardestBefore, String hardestAfter) {
        }
        List<Change> changes = rows.parallelStream().map(r -> {
            int[][] givens = grid(r.get("givens"));
            ExtendedSolver.Result b = base.solve(givens), a = full.solve(givens);
            return new Change(r.get("difficulty"), b.score(), a.score(), b.hardestName(), a.hardestName());
        }).toList();
        Map<String, List<Change>> byDifficulty = new LinkedHashMap<>();
        for (String d : List.of("TRIVIAL", "EASY", "MEDIUM", "HARD", "EXPERT", "FIENDISH")) byDifficulty.put(d, new ArrayList<>());
        for (Change c : changes) byDifficulty.get(c.difficulty()).add(c);
        List<List<?>> table = new ArrayList<>();
        Map<String, Integer> takeovers = new TreeMap<>();
        for (Map.Entry<String, List<Change>> e : byDifficulty.entrySet()) {
            List<Change> cs = e.getValue();
            if (cs.isEmpty()) continue;
            long scoreChanged = cs.stream().filter(c -> c.before() != c.after()).count();
            long hardestChanged = cs.stream().filter(c -> !c.hardestBefore().equals(c.hardestAfter())).count();
            double meanDelta = cs.stream().mapToInt(c -> c.after() - c.before()).average().orElse(0);
            table.add(List.of(e.getKey(), cs.size(), scoreChanged, hardestChanged, String.format(Locale.ROOT, "%+.1f", meanDelta)));
            for (Change c : cs) {
                if (!c.hardestBefore().equals(c.hardestAfter())) takeovers.merge(c.hardestBefore() + " → " + c.hardestAfter(), 1, Integer::sum);
            }
        }
        table(List.of("difficulty", "puzzles", "score changes", "hardest step changes", "mean score change"), table);
        if (!takeovers.isEmpty()) {
            md.append("\nHardest step, before → after:\n\n");
            takeovers.entrySet().stream().sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                    .forEach(e -> md.append("- ").append(e.getKey()).append(": ").append(e.getValue()).append('\n'));
        }
    }

    // ---------------------------------------------------------------- examples

    private void examples(List<int[][]> pool, List<Integer> stuck, List<ExtendedSolver.Result> full, Path out) throws IOException {
        StringBuilder text = new StringBuilder("# Where each candidate fires: the puzzle's givens, the step (0-based) and the move.\n"
                + "# Replay with the experiment's solver (every candidate) to reach the board.\n");
        for (CandidateStrategies.Entry c : CandidateStrategies.candidates()) {
            text.append("\n").append(c.name()).append('\n');
            int found = 0;
            for (int i = 0; i < pool.size() && found < EXAMPLES_PER_STRATEGY; i++) {
                List<ExtendedSolver.Step> steps = full.get(i).steps();
                for (int k = 0; k < steps.size(); k++) {
                    ExtendedSolver.Step s = steps.get(k);
                    if (!s.entry().name().equals(c.name())) continue;
                    text.append(String.format(Locale.ROOT, "  %s step %d%s: %s; pattern cells %s, digits %s%n", flat(pool.get(i)), k,
                            s.links() > 0 ? " (" + s.links() + " links" + (s.twinLink() ? ", twin link" : "") + ")" : "",
                            s.move(), s.move().getReason() == null ? "-" : s.move().getReason().cells(),
                            s.move().getReason() == null ? "-" : s.move().getReason().digits()));
                    found++;
                    break;
                }
            }
            if (found == 0) text.append("  (never fired)\n");
        }
        Files.createDirectories(out);
        Files.writeString(out.resolve("strategy-examples.txt"), text);
        md.append("\nExample boards for each candidate: `strategy-examples.txt`.\n");
        if (stuck.isEmpty()) md.append("\n(No stalled puzzles in this pool.)\n");
    }

    // ---------------------------------------------------------------- helpers

    static int[][] grid(String cells) {
        int[][] g = new int[SIZE][SIZE];
        for (int i = 0; i < SIZE * SIZE; i++) g[i / SIZE][i % SIZE] = cells.charAt(i) - '0';
        return g;
    }

    static String flat(int[][] grid) {
        StringBuilder s = new StringBuilder();
        for (int[] row : grid) for (int v : row) s.append(v);
        return s.toString();
    }

    private void table(List<String> header, List<? extends List<?>> rows) {
        md.append("| ").append(String.join(" | ", header)).append(" |\n|").append(" --- |".repeat(header.size())).append('\n');
        for (List<?> row : rows) md.append("| ").append(row.stream().map(String::valueOf).collect(Collectors.joining(" | "))).append(" |\n");
    }

    private static String pct(int part, int whole) {
        return String.format(Locale.ROOT, "%.0f%%", 100.0 * part / whole);
    }

    private static String fmt(double v) {
        return v == Math.floor(v) ? String.valueOf((int) v) : String.valueOf(v);
    }

    private static double secondsSince(long start) {
        return (System.nanoTime() - start) / 1e9;
    }
}
