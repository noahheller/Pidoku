package dev.noahheller.pidokuengine.calibration;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.solving.DifficultyScorer;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.strategy.Tier;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What the human solver's trace says about one puzzle: the terms of the current score and the
 * candidates a calibrated score could use, all by name so models can pick them.
 */
final class PuzzleFeatures {

    final boolean solved;
    final int score;
    final StrategyEnum hardest;
    /** Feature name to value, in a fixed order (the columns of features.csv). */
    final Map<String, Double> values;

    private PuzzleFeatures(boolean solved, int score, StrategyEnum hardest, Map<String, Double> values) {
        this.solved = solved;
        this.score = score;
        this.hardest = hardest;
        this.values = values;
    }

    double get(String name) {
        Double value = values.get(name);
        if (value == null) throw new IllegalArgumentException("No feature " + name + ", only " + values.keySet());
        return value;
    }

    static PuzzleFeatures of(int[][] givens, PidokuRules rules) {
        PidokuPuzzle puzzle = new HumanPidokuSolver(rules).solve(givens);
        SolveTrace trace = puzzle.getSolveTrace();
        List<SolveTrace.Step> steps = trace.getSteps();

        int empty = 0;
        for (int[] row : givens) for (int v : row) if (v == PidokuRules.EMPTY) empty++;
        int cells = givens.length * givens.length;

        double[] costs = steps.stream().mapToDouble(SolveTrace.Step::getCost).toArray();
        Arrays.sort(costs);
        int[] options = steps.stream().mapToInt(SolveTrace.Step::getOptions).toArray();

        int repeatedPlacements = 0;
        int longestNarrowRun = 0;
        int run = 0;
        int emptyNow = empty;
        for (SolveTrace.Step step : steps) {
            // The same test as SolveTrace's bottleneck count, run as a streak.
            if (step.getOptions() <= SolveTrace.BOTTLENECK_OPTIONS && emptyNow >= SolveTrace.BOTTLENECK_MIN_EMPTY) {
                longestNarrowRun = Math.max(longestNarrowRun, ++run);
            } else {
                run = 0;
            }
            if (step.isPlacement()) {
                emptyNow--;
                if (rules.getDigitFrequency(step.getValue()) > 1) repeatedPlacements++;
            }
        }

        double dependency = trace.getDependency();
        double narrowness = Math.max(0, DifficultyScorer.dependencyReference(empty) - dependency);
        double maxStep = trace.getMaxStepCost();
        double top10 = topSum(costs, DifficultyScorer.TOP_STEPS);

        Map<String, Double> v = new LinkedHashMap<>();
        v.put("score", (double) trace.getTotalScore());
        v.put("log_score", Math.log(Math.max(1, trace.getTotalScore())));
        v.put("clues", (double) (cells - empty));
        v.put("empty", (double) empty);
        v.put("steps", (double) steps.size());
        v.put("placements", (double) trace.getPlacementCount());
        v.put("eliminations", (double) (steps.size() - trace.getPlacementCount()));
        v.put("max_step", maxStep);
        v.put("top1", topSum(costs, 1));
        v.put("top3", topSum(costs, 3));
        v.put("top5", topSum(costs, 5));
        v.put("top10", top10);
        v.put("top20", topSum(costs, 20));
        v.put("total_cost", Arrays.stream(costs).sum());
        v.put("dep15", meanFirst(options, 15));
        v.put("dep25", dependency);
        v.put("dep35", meanFirst(options, 35));
        v.put("narrowness", narrowness);
        v.put("bottlenecks", (double) trace.getBottleneckSteps());
        v.put("narrow_run", (double) longestNarrowRun);
        v.put("repeated_placements", (double) repeatedPlacements);
        v.put("max_tier", trace.getHardestStrategy() == null ? 0.0 : trace.getHardestStrategy().getTier().ordinal());
        // The current score's four terms, as DifficultyScorer weighs them.
        v.put("term_max", DifficultyScorer.MAX_STEP_WEIGHT * maxStep);
        v.put("term_top", top10);
        v.put("term_narrow", DifficultyScorer.DEPENDENCY_WEIGHT * narrowness);
        v.put("term_placements", DifficultyScorer.PLACEMENT_WEIGHT * trace.getPlacementCount());
        for (Tier tier : Tier.values()) {
            v.put("tier_" + tier.name().toLowerCase(), 0.0);
        }
        for (StrategyEnum strategy : StrategyEnum.values()) {
            int uses = trace.getUseCount(strategy);
            v.put("uses_" + strategy.name(), (double) uses);
            v.merge("tier_" + strategy.getTier().name().toLowerCase(), (double) uses, Double::sum);
        }
        return new PuzzleFeatures(trace.isSolved(), trace.getTotalScore(), trace.getHardestStrategy(), v);
    }

    private static double topSum(double[] ascending, int n) {
        double sum = 0;
        for (int i = ascending.length - 1; i >= Math.max(0, ascending.length - n); i--) sum += ascending[i];
        return sum;
    }

    private static double meanFirst(int[] options, int n) {
        int k = Math.min(n, options.length);
        if (k == 0) return 0;
        double sum = 0;
        for (int i = 0; i < k; i++) sum += options[i];
        return sum / k;
    }

    /** A grid stored as in the puzzles table: row-major, one digit per cell, 0 for empty. */
    static int[][] grid(String cells, int size) {
        if (cells.length() != size * size) {
            throw new IllegalArgumentException("A " + size + "x" + size + " grid needs " + size * size + " cells, got " + cells.length());
        }
        int[][] grid = new int[size][size];
        for (int i = 0; i < cells.length(); i++) grid[i / size][i % size] = cells.charAt(i) - '0';
        return grid;
    }
}
