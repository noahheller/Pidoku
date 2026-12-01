package dev.noahheller.pidokuengine.calibration;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Solve times as {@code log(time) = player effect + f(puzzle features)}, fitted on individual
 * solves. The player effect takes out fast and slow players (ROADMAP §9), so one solve of a
 * puzzle by one player still says something about the puzzle. Player effects are shrunk toward
 * 0 (as if each player also had {@link #PLAYER_PRIOR} solves at the average speed), so a player
 * with one solve doesn't absorb that solve entirely.
 */
final class TimeModel {

    static final double PLAYER_PRIOR = 2.0;
    static final double PUZZLE_PRIOR = 1.0;
    private static final int MAX_ITERATIONS = 200;
    private static final double TOLERANCE = 1e-10;

    record Solve(long player, long puzzle, double logTime) {
    }

    /** f's coefficients ({intercept, b1..bk}) and every player's effect. */
    record Fit(double[] coef, Map<Long, Double> players) {
        double predict(long player, double[] x) {
            return Stats.predict(coef, x) + players.getOrDefault(player, 0.0);
        }
    }

    /** Fits the model; {@code features} gives each puzzle's predictors (may be empty: players only). */
    static Fit fit(List<Solve> solves, Function<Long, double[]> features, double lambda) {
        int n = solves.size();
        double[][] x = new double[n][];
        double[] w = new double[n];
        for (int i = 0; i < n; i++) {
            x[i] = features.apply(solves.get(i).puzzle());
            w[i] = 1;
        }
        Map<Long, Double> players = new HashMap<>();
        double[] coef = null;
        double[] y = new double[n];
        for (int iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
            for (int i = 0; i < n; i++) y[i] = solves.get(i).logTime() - players.getOrDefault(solves.get(i).player(), 0.0);
            coef = Stats.ridge(x, y, w, lambda);

            Map<Long, double[]> sums = new HashMap<>();
            for (int i = 0; i < n; i++) {
                Solve s = solves.get(i);
                double[] acc = sums.computeIfAbsent(s.player(), k -> new double[2]);
                acc[0] += s.logTime() - Stats.predict(coef, x[i]);
                acc[1]++;
            }
            double change = 0;
            for (Map.Entry<Long, double[]> e : sums.entrySet()) {
                double effect = e.getValue()[0] / (e.getValue()[1] + PLAYER_PRIOR);
                change = Math.max(change, Math.abs(effect - players.getOrDefault(e.getKey(), 0.0)));
                players.put(e.getKey(), effect);
            }
            if (change < TOLERANCE) break;
        }
        return new Fit(coef, players);
    }

    /**
     * Leave-one-puzzle-out: each puzzle's solves are predicted by a fit that never saw that
     * puzzle, from its features and the players' effects on other puzzles.
     *
     * @return the held-out errors (actual - predicted log time), one per solve
     */
    static double[] crossValidate(List<Solve> solves, Function<Long, double[]> features, double lambda) {
        Map<Long, List<Solve>> byPuzzle = new HashMap<>();
        for (Solve s : solves) byPuzzle.computeIfAbsent(s.puzzle(), k -> new ArrayList<>()).add(s);
        List<Double> errors = new ArrayList<>();
        for (Map.Entry<Long, List<Solve>> held : byPuzzle.entrySet()) {
            List<Solve> train = solves.stream().filter(s -> s.puzzle() != held.getKey()).toList();
            if (train.isEmpty()) continue;
            Fit fit = fit(train, features, lambda);
            double[] x = features.apply(held.getKey());
            for (Solve s : held.getValue()) errors.add(s.logTime() - fit.predict(s.player(), x));
        }
        return errors.stream().mapToDouble(Double::doubleValue).toArray();
    }

    static double rmse(double[] errors) {
        double sum = 0;
        for (double e : errors) sum += e * e;
        return Math.sqrt(sum / errors.length);
    }

    /**
     * The descriptive version: {@code log(time) = mean + player + puzzle}, both effects shrunk
     * toward 0. A puzzle's effect is how much slower than average it played, on a log scale,
     * once who played it is taken out.
     */
    record Effects(double mean, Map<Long, Double> players, Map<Long, Double> puzzles, Map<Long, Integer> solvesPerPuzzle) {
    }

    static Effects effects(List<Solve> solves) {
        double mean = solves.stream().mapToDouble(Solve::logTime).average().orElse(0);
        Map<Long, Double> players = new HashMap<>();
        Map<Long, Double> puzzles = new HashMap<>();
        Map<Long, Integer> counts = new HashMap<>();
        for (Solve s : solves) counts.merge(s.puzzle(), 1, Integer::sum);
        for (int iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
            double change = update(solves, players, puzzles, mean, true);
            change = Math.max(change, update(solves, players, puzzles, mean, false));
            double residual = 0;
            for (Solve s : solves) residual += s.logTime() - players.get(s.player()) - puzzles.get(s.puzzle());
            double newMean = residual / solves.size();
            change = Math.max(change, Math.abs(newMean - mean));
            mean = newMean;
            if (change < TOLERANCE) break;
        }
        return new Effects(mean, players, puzzles, counts);
    }

    private static double update(List<Solve> solves, Map<Long, Double> players, Map<Long, Double> puzzles,
                                 double mean, boolean updatePlayers) {
        Map<Long, double[]> sums = new HashMap<>();
        for (Solve s : solves) {
            long key = updatePlayers ? s.player() : s.puzzle();
            double other = updatePlayers ? puzzles.getOrDefault(s.puzzle(), 0.0) : players.getOrDefault(s.player(), 0.0);
            double[] acc = sums.computeIfAbsent(key, k -> new double[2]);
            acc[0] += s.logTime() - mean - other;
            acc[1]++;
        }
        Map<Long, Double> target = updatePlayers ? players : puzzles;
        double prior = updatePlayers ? PLAYER_PRIOR : PUZZLE_PRIOR;
        double change = 0;
        for (Map.Entry<Long, double[]> e : sums.entrySet()) {
            double effect = e.getValue()[0] / (e.getValue()[1] + prior);
            change = Math.max(change, Math.abs(effect - target.getOrDefault(e.getKey(), 0.0)));
            target.put(e.getKey(), effect);
        }
        return change;
    }
}
