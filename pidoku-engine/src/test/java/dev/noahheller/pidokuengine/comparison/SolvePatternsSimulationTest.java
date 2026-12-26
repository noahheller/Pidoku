package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.comparison.SolvePatterns.Group;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Moment;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Solve;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.SplittableRandom;
import java.util.TreeMap;
import java.util.stream.IntStream;

import static dev.noahheller.pidokuengine.strategy.StrategyEnum.HIDDEN_PAIR;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.INTERSECTION_REMOVAL;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.NAKED_PAIR;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.NAKED_QUAD;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.NAKED_TRIPLE;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.W_WING;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.X_WING;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Made-up players, to measure what {@link SolvePatterns} gets wrong: how many players nothing in
 * particular holds up are told a technique does, and how many a technique really holds up are told so.
 *
 * <p>What a player meets is drawn from what puzzles really need: 300 generated at each difficulty
 * (engine 1.3.0), solved with the singles in any order, and read by {@link Solve#of}. Easy and medium
 * had no digit that needed an elimination; harder ones have less than one clean moment each, which is
 * why it takes tens of solves to say anything.
 *
 * <p>How it goes is a think, log-normal around the player's usual with good and bad days, or a real
 * stall. An ordinary think past the solve's threshold is the detector's noise. Expected is one or
 * two of those for each real stall, from the developer's own hard solves with the 30 s minimum; the
 * stress case is ten. In half the cases thinks and stalls grow with a technique's cost, as they do
 * for everyone.
 *
 * <p>Measured with 2,000 players each. Told something wrong, in the worst of the cases (someone who
 * plays only hard puzzles and is stopped by 4 in 10 of what they need):
 * <pre>
 *                  after 10     30    100 solves    looking after every 10th of 100
 * expected noise         0%   0.5%          2.2%    4.7%
 * stress                 0%   0.5%          2.1%    4.2%
 * </pre>
 * Told what's right, for a technique that stops them 85% of the time when others do 12% (or more by
 * cost), on expected noise:
 * <pre>
 *                  after 10           30    100 solves
 * hard puzzles         0.5%    29 to 37%    98%
 * daily puzzles          0%      0 to 1%    30 to 76%
 * </pre>
 * X-Wings and W-Wings are never found: there's hardly anything as hard to compare them with.
 */
class SolvePatternsSimulationTest {

    /** Engine puzzles' moments: how many puzzles of 300 had 0, 1, 2, ... of them, and which techniques they were of. */
    private record Needs(int[] moments, Map<StrategyEnum, Integer> techniques) {
    }

    private static final Map<String, Needs> NEEDS = Map.of(
            "EASY", new Needs(new int[]{300}, Map.of()),
            "MEDIUM", new Needs(new int[]{300}, Map.of()),
            "HARD", new Needs(new int[]{137, 130, 26, 7}, new TreeMap<>(Map.of(NAKED_PAIR, 121, INTERSECTION_REMOVAL, 79, HIDDEN_PAIR, 3))),
            "EXPERT", new Needs(new int[]{154, 95, 39, 12}, new TreeMap<>(Map.of(NAKED_PAIR, 75, INTERSECTION_REMOVAL, 64, HIDDEN_PAIR, 5,
                    NAKED_TRIPLE, 4, NAKED_QUAD, 1, X_WING, 60))),
            "FIENDISH", new Needs(new int[]{113, 117, 48, 16, 3, 2}, new TreeMap<>(Map.of(NAKED_PAIR, 105, INTERSECTION_REMOVAL, 68,
                    HIDDEN_PAIR, 7, X_WING, 3, W_WING, 100))));

    private static final List<String> HARD = List.of("HARD");
    private static final List<String> DAILIES = List.of("EASY", "MEDIUM", "HARD", "EXPERT", "FIENDISH");
    private static final List<String> HARDEST = List.of("EXPERT", "FIENDISH");

    private static final int PLAYERS = 2_000;
    /** Spread of the logarithm of a think, one to the next and one day to the next. */
    private static final double SPREAD = 0.8, DAYS = 0.4;

    /**
     * A kind of player.
     *
     * @param stall     how often a naked pair really stops them
     * @param noise     otherwise, how often an ordinary think before one passes the threshold for stuck
     * @param byCost    stalls and thinks grow with a technique's cost
     * @param weak      the technique that really holds them up, or null
     * @param weakStall how often it does
     */
    private record Kind(double stall, double noise, boolean byCost, StrategyEnum weak, double weakStall) {

        Outcome play(StrategyEnum technique, double day, SplittableRandom random) {
            double harder = byCost ? technique.getCost() / NAKED_PAIR.getCost() : 1;
            // Odds that grow with the cost.
            double real = technique == weak ? weakStall : stall * harder / (1 - stall + stall * harder);
            if (random.nextDouble() < real) return random.nextDouble() < 0.9 ? Outcome.HELD_UP : Outcome.UNSURE;
            // In units of the threshold.
            double think = harder * Math.exp(normalAt(noise) * Math.hypot(SPREAD, DAYS) + SPREAD * random.nextGaussian() + DAYS * day);
            if (think >= SolvePatterns.HELD_UP_FACTOR) return Outcome.HELD_UP;
            // And now and then a wrong digit on the way.
            return think >= 1 || random.nextDouble() < 0.08 ? Outcome.UNSURE : Outcome.OWN;
        }
    }

    /** The point a standard normal is below with probability {@code p}, near enough (logistic approximation). */
    private static double normalAt(double p) {
        return Math.log(p / (1 - p)) / 1.702;
    }

    private static List<Solve> solves(Kind kind, List<String> difficulties, int count, SplittableRandom random) {
        List<Solve> solves = new ArrayList<>(count);
        boolean fillsInNotes = random.nextBoolean();
        for (int i = 0; i < count; i++) {
            String difficulty = difficulties.get(random.nextInt(difficulties.size()));
            Needs needs = NEEDS.get(difficulty);
            double day = random.nextGaussian();
            int n = 0;
            for (int at = random.nextInt(IntStream.of(needs.moments()).sum()); at >= needs.moments()[n]; n++) at -= needs.moments()[n];
            List<Moment> moments = new ArrayList<>(n);
            for (int k = 0; k < n; k++) {
                int at = random.nextInt(needs.techniques().values().stream().mapToInt(Integer::intValue).sum());
                for (Map.Entry<StrategyEnum, Integer> t : needs.techniques().entrySet()) {
                    at -= t.getValue();
                    if (at < 0) {
                        moments.add(new Moment(t.getKey(), kind.play(t.getKey(), day, random)));
                        break;
                    }
                }
            }
            // Mostly the same way of playing.
            solves.add(new Solve(new Group(difficulty, fillsInNotes ^ random.nextInt(100) < 15), moments));
        }
        return solves;
    }

    /** The share of players (in percent) told that something other than their weakness (or, {@code found}, that their weakness) holds them up. */
    private static double share(Kind kind, List<String> difficulties, int[] lookAfter, boolean found) {
        int most = IntStream.of(lookAfter).max().orElseThrow();
        long told = IntStream.range(0, PLAYERS).parallel().filter(player -> {
            List<Solve> solves = solves(kind, difficulties, most, new SplittableRandom(player));
            // Newest first: after n solves, the last n of the list.
            return IntStream.of(lookAfter).anyMatch(n -> SolvePatterns.of(solves.subList(most - n, most)).heldUpBy().stream()
                    .anyMatch(t -> (t.strategy() == kind.weak()) == found));
        }).count();
        return 100.0 * told / PLAYERS;
    }

    private static final int[][] LOOKS = {{10}, {30}, {100}, {10, 20, 30, 40, 50, 60, 70, 80, 90, 100}};

    private static void assertRarelyWrong(double stall, double noise, double atMost) {
        for (List<String> difficulties : List.of(HARD, DAILIES, HARDEST)) {
            for (boolean byCost : new boolean[]{false, true}) {
                for (int[] looks : LOOKS) {
                    double wrong = share(new Kind(stall, noise, byCost, null, 0), difficulties, looks, false);
                    String label = "%s, stall %.2f, noise %.2f, by cost %s, after %s: %.1f%%"
                            .formatted(difficulties, stall, noise, byCost, Arrays.toString(looks), wrong);
                    assertTrue(wrong <= atMost, label);
                }
            }
        }
    }

    @Test
    void aPlayerNothingInParticularHoldsUpIsRarelyToldOtherwise() {
        // One and a half false moments for each real one, from a player seldom stopped to one stopped by nearly half.
        for (double stall : new double[]{0.1, 0.25, 0.4}) assertRarelyWrong(stall, 1.5 * stall, 5);
    }

    @Test
    void evenWithADetectorThatIsMostlyWrong() {
        // Ten false moments for each real one.
        assertRarelyWrong(0.08, 0.8, 5);
    }

    @Test
    void aRealStrongWeaknessIsFoundGivenEnoughSolves() {
        for (StrategyEnum weak : List.of(NAKED_PAIR, INTERSECTION_REMOVAL)) {
            for (boolean byCost : new boolean[]{false, true}) {
                Kind kind = new Kind(0.12, 0.18, byCost, weak, 0.85);
                double[] hard = {share(kind, HARD, LOOKS[0], true), share(kind, HARD, LOOKS[1], true), share(kind, HARD, LOOKS[2], true)};
                double[] dailies = {share(kind, DAILIES, LOOKS[0], true), share(kind, DAILIES, LOOKS[1], true), share(kind, DAILIES, LOOKS[2], true)};
                String label = "%s, by cost %s: hard %s, dailies %s".formatted(weak, byCost, Arrays.toString(hard), Arrays.toString(dailies));
                assertTrue(hard[1] >= 25, label);
                assertTrue(hard[2] >= 90, label);
                assertTrue(dailies[2] >= 25, label);
                assertTrue(share(kind, HARD, LOOKS[3], false) <= 1, "and nothing else is blamed");
            }
        }
    }
}
