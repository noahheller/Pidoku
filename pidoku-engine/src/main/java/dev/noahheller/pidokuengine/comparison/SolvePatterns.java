package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Which techniques keep holding a player up, and which they get past on their own, across many of
 * their solves. One solve is only ever described; this is the one place that says something about
 * the player, so it speaks only past an evidence bar, and says nothing whenever it isn't sure.
 *
 * <p>It counts {@link Moment}s: digits the board needed an elimination for, each put down to one
 * technique or left out. A technique is judged once it came up at least {@link #MIN_TIMES} times in
 * at least {@link #MIN_PUZZLES} puzzles. Then:
 * <ul>
 *     <li>it's a win when the player got past it on their own at least {@link #RELIABLE} of the time;</li>
 *     <li>it holds them up when it did so more than half the time, in at least {@link #MIN_PUZZLES}
 *     puzzles, at least once in the last {@link #RECENT} times it came up, and clearly more than
 *     other techniques about as hard or harder do on puzzles like those (see {@link #clearlyMore});</li>
 *     <li>otherwise nothing is said about it.</li>
 * </ul>
 *
 * <p>Being stuck is judged from when digits went in, and that's noisy: a long think can be a notes
 * pass, checking, or looking up from the board. On a single solve the player sees each moment and
 * can say so; here it would only show as a number. So "held up" asks for more than {@link Stuck}
 * does ({@link #HELD_UP_FACTOR}), and what's in between counts for neither side.
 *
 * @param enough   at least one technique came up often enough to judge; if not, there aren't enough
 *                 solves to tell anything yet
 * @param wins     what the player gets past on their own, cheapest technique first
 * @param heldUpBy what holds them up, cheapest technique first
 */
public record SolvePatterns(boolean enough, List<Technique> wins, List<Technique> heldUpBy) {

    /** A technique isn't judged before it came up this often: under that, one or two moments decide the rate. */
    static final int MIN_TIMES = 5;
    /**
     * ...in this many puzzles. The times it held the player up have to be spread over as many, so
     * one bad day isn't a pattern.
     */
    static final int MIN_PUZZLES = 3;
    /** Got past on their own this often, a technique is a win: 4 of 5 at the least evidence. */
    static final double RELIABLE = 0.8;
    /** A technique that didn't hold them up once in the last this many times is one they handle now, whatever the total says. */
    static final int RECENT = 3;
    /**
     * A group (see {@link Group}) says how the player does on techniques as hard only with this many
     * moments of them; a technique is compared only on at least {@link #MIN_TIMES} of its own in such groups.
     */
    static final int MIN_COMPARABLE = 5;
    /**
     * A think the player got out of alone held them up only from this many times the solve's
     * {@link SolveComparison#stuckAtMs()}, a digit: at least a minute, and four times their usual.
     * From the threshold to there a think is counted as neither. An ordinary think that strays past
     * the threshold is most often just past it, so this drops most of those, and few real stalls:
     * those run to minutes.
     */
    static final int HELD_UP_FACTOR = 2;
    /**
     * A technique is compared with those costing at least this much of its own cost: about as hard,
     * or harder. Harder techniques take everyone longer, so against easier ones the hardest a player
     * meets would always seem to hold them up. A harder one can only make the comparison kinder. It
     * leaves little or nothing to compare the hardest with (a W-Wing), and nothing is then said.
     */
    static final double SIMILAR_COST = 0.75;
    /** "Clearly more" is at least this much over the player's rate on those: a difference worth acting on. */
    static final double MARGIN = 0.2;
    /**
     * ...and is this unlikely to be chance. The margin alone isn't enough: with 5 moments, a player
     * held up by everything equally often is easily 20 points over on some technique, and a margin
     * wide enough to rule that out would be far too wide at 40. {@code SolvePatternsSimulationTest}
     * measures how often a player nothing in particular holds up is told otherwise: under 5% of them,
     * looking at the page after every tenth solve up to a hundred. At 0.02 it was up to 9%.
     */
    static final double CHANCE = 0.01;
    /** Lets a rate that's exactly on a limit count as reaching it. */
    private static final double ROUNDING = 1e-9;
    /** Solves given as examples of a technique holding the player up. */
    static final int MAX_EXAMPLES = 2;

    /** How a moment went. */
    public enum Outcome {
        /**
         * One of the solve's {@link Stuck} moments, and clearly one: a hint, or a think of at least
         * {@link #HELD_UP_FACTOR} times the threshold, a digit, that they got out of alone or that
         * ended in a wrong digit in this cell. What the player said they weren't stuck at isn't one.
         */
        HELD_UP,
        /** On their own: straight from the digit before it, no hint, and not {@link Stuck} at all. */
        OWN,
        /**
         * Neither: stuck by the solve's own measure but not clearly, or not stuck but with a wrong
         * digit or an erase on the way, so it isn't known that they found it. It came up, so it's
         * in {@code times}, and that's all: it can only make the page quieter.
         */
        UNSURE
    }

    /**
     * A digit the board needed an elimination for, and the one technique it's evidence of.
     *
     * <p>It's a correct digit new to the board, with no single open just before it, and it counts
     * only if everything points to the same technique: the way on the board offered then (what a
     * stall there was a stall at), what the digit needed, and every elimination credited to it. When
     * they differ (the easiest way on was a naked pair, but the digit they went on to write needed an
     * X-Wing, or it needed both), a stall can't be put down to either, so the moment is left out,
     * stalled or not: leaving out only the stalls would make both look easier than they are. An
     * elimination is credited to the first digit that needed it and never again, so the digits a
     * naked pair opens up are one moment, not three.
     *
     * <p>Only techniques that eliminate count. The singles are what every puzzle is made of. A twin
     * split isn't one either: it places a digit, found by looking at the digits rather than at
     * candidates, so there's nothing of its kind to compare it with, and a digit with one on the way
     * is left out like any other that needed two things.
     */
    public record Moment(StrategyEnum technique, Outcome outcome) {
    }

    /**
     * What makes solves comparable. A player who fills in notes before a hard puzzle and jumps
     * straight into an easy one is playing two different games.
     *
     * @param difficulty    the puzzle's difficulty, by whatever name the caller has for it
     * @param filledInNotes the player filled in notes across the board (by hand, or all at once)
     */
    public record Group(String difficulty, boolean filledInNotes) {
    }

    /** One solve's moments, in the order they were played. */
    public record Solve(Group group, List<Moment> moments) {

        public Solve {
            moments = List.copyOf(moments);
        }

        /**
         * Reads a solve's moments. Left out is whatever can't be judged:
         * <ul>
         *     <li>everything after a {@link Placement#RESUMED} marker: digits written on another device
         *     (or wiped by a restart) aren't in the log, so the board from there on isn't known;</li>
         *     <li>when the analysis ran out of time, everything from the last digit it worked out: it may
         *     have been cut short, and credited with eliminations the digit didn't need;</li>
         *     <li>a find of several digits after a long think, unless its first digit is the only one
         *     that needed an elimination: the think was before all of them;</li>
         *     <li>a digit written soon after a long think that ended in a wrong digit in another cell.</li>
         * </ul>
         *
         * @param log        the placements {@code comparison} was made from
         * @param comparison without the player's notes, but with their notes passes and the moves they
         *                   said they weren't stuck before
         */
        public static Solve of(Group group, List<Placement> log, SolveComparison comparison) {
            List<Analyzed> moves = comparison.moves();
            int end = 0;
            while (end < log.size() && !log.get(end).isResumed()) end++;
            if (!comparison.withinBudget()) {
                int last = Math.min(end, moves.size()) - 1;
                while (last >= 0 && !neededElimination(moves.get(last))) last--;
                end = Math.max(0, last);
            }

            Map<Integer, Stuck> stuckAt = new HashMap<>();
            Set<Integer> mixedFinds = new HashSet<>();
            for (Stuck s : comparison.stuck()) {
                stuckAt.put(s.move(), s);
                boolean mixed = false;
                for (int i = s.move() + 1; i < s.move() + s.digits(); i++) mixed |= !moves.get(i).direct();
                if (mixed) for (int i = s.move(); i < s.move() + s.digits(); i++) mixedFinds.add(i);
            }

            List<Moment> moments = new ArrayList<>();
            // The first move since the last correct digit new to the board.
            int since = 0;
            for (int i = 0; i < Math.min(end, moves.size()); i++) {
                Analyzed m = moves.get(i);
                if (!m.correct() || m.placement().isErase() || (m.direct() && m.technique() == null)) continue;
                StrategyEnum technique = mixedFinds.contains(i) ? null : technique(m);
                Outcome outcome = technique == null ? null : outcome(moves, since, i, stuckAt, HELD_UP_FACTOR * comparison.stuckAtMs());
                if (outcome != null) moments.add(new Moment(technique, outcome));
                since = i + 1;
            }
            return new Solve(group, moments);
        }

        /** The digit wasn't there for a single to place: the solver worked out (or tried to) what it needed. */
        private static boolean neededElimination(Analyzed m) {
            return m.correct() && !m.direct() && m.technique() != null;
        }

        /** The one technique a digit is evidence of, or null (see {@link Moment}). */
        private static StrategyEnum technique(Analyzed m) {
            if (!neededElimination(m) || m.before() == null || m.before().options() > 0) return null;
            StrategyEnum technique = m.technique();
            if (technique.placesDigits() || m.placedBy() == StrategyEnum.TWIN_SPLIT || m.before().easiest() != technique) return null;
            return !m.found().isEmpty() && m.found().stream().allMatch(f -> f == technique) ? technique : null;
        }

        /** How digit {@code i} went, given the moves from {@code since} on (wrong digits and erases) before it; null if that isn't clear. */
        private static Outcome outcome(List<Analyzed> moves, int since, int i, Map<Integer, Stuck> stuckAt, long clearlyMs) {
            Stuck stuck = stuckAt.get(i);
            if (stuck != null && clearly(stuck, clearlyMs)) return Outcome.HELD_UP;
            // A hint they said they weren't stuck at: not a stall, and not their own.
            if (stuck == null && moves.get(i).hintSteps() > 0) return null;
            int cell = moves.get(i).placement().cell();
            boolean heldUp = false, elsewhere = false;
            for (int j = since; j < i; j++) {
                Stuck guess = stuckAt.get(j);
                if (guess == null || guess.unstuck() != Unstuck.GUESS) continue;
                // Wrong, then right in the same cell with nothing else touched: one moment. Else the
                // think may have been about something else, but it can't be called getting past this.
                boolean sameCell = true;
                for (int k = j; k < i; k++) sameCell &= moves.get(k).placement().cell() == cell;
                if (!sameCell) elsewhere = true;
                else heldUp |= clearly(guess, clearlyMs);
            }
            if (elsewhere) return stuck == null ? null : Outcome.UNSURE;
            if (heldUp) return Outcome.HELD_UP;
            return since == i && stuck == null ? Outcome.OWN : Outcome.UNSURE;
        }

        /** Held up beyond doubt: a hint, or a think of at least {@code clearlyMs} a digit. */
        private static boolean clearly(Stuck stuck, long clearlyMs) {
            return stuck.unstuck() == Unstuck.HINT || stuck.thinkMs() / stuck.digits() >= clearlyMs;
        }
    }

    /**
     * What's known about one technique.
     *
     * @param times     how often it came up
     * @param heldUp    how many of those held the player up
     * @param own       how many they got past on their own
     * @param puzzles   in how many puzzles it came up
     * @param elsewhere for one that holds them up, how often techniques about as hard or harder did
     *                  on puzzles like these (0 to 1); null for a win
     * @param examples  for one that holds them up, solves in which it did, newest first (at most
     *                  {@link #MAX_EXAMPLES}): indexes into the solves given
     */
    public record Technique(StrategyEnum strategy, int times, int heldUp, int own, int puzzles, Double elsewhere, List<Integer> examples) {

        public Technique {
            examples = List.copyOf(examples);
        }
    }

    /** Moments of one technique, or of several, in one group. */
    private static final class Count {
        int times, heldUp;

        void add(Moment m) {
            times++;
            if (m.outcome() == Outcome.HELD_UP) heldUp++;
        }

        void add(Count other) {
            times += other.times;
            heldUp += other.heldUp;
        }
    }

    /** @param solves the player's solves, newest first, each of a different puzzle */
    public static SolvePatterns of(List<Solve> solves) {
        Map<StrategyEnum, Map<Group, Count>> byTechnique = new EnumMap<>(StrategyEnum.class);
        for (Solve solve : solves) {
            for (Moment m : solve.moments()) {
                byTechnique.computeIfAbsent(m.technique(), t -> new HashMap<>()).computeIfAbsent(solve.group(), g -> new Count()).add(m);
            }
        }

        boolean enough = false;
        List<Technique> wins = new ArrayList<>(), heldUpBy = new ArrayList<>();
        for (Map.Entry<StrategyEnum, Map<Group, Count>> e : byTechnique.entrySet()) {
            StrategyEnum strategy = e.getKey();
            int times = 0, heldUp = 0, own = 0, puzzles = 0, recentHeldUp = 0;
            List<Integer> heldUpIn = new ArrayList<>();
            for (int i = 0; i < solves.size(); i++) {
                List<Moment> moments = solves.get(i).moments().stream().filter(m -> m.technique() == strategy).toList();
                if (moments.isEmpty()) continue;
                puzzles++;
                // Newest first within the solve too.
                for (Moment m : moments.reversed()) {
                    if (m.outcome() == Outcome.OWN) own++;
                    if (m.outcome() == Outcome.HELD_UP) {
                        heldUp++;
                        if (times < RECENT) recentHeldUp++;
                        if (heldUpIn.isEmpty() || heldUpIn.getLast() != i) heldUpIn.add(i);
                    }
                    times++;
                }
            }
            if (times < MIN_TIMES || puzzles < MIN_PUZZLES) continue;

            if (own >= RELIABLE * times - ROUNDING) {
                enough = true;
                wins.add(new Technique(strategy, times, heldUp, own, puzzles, null, List.of()));
                continue;
            }
            Comparison comparison = Comparison.of(sides(strategy, byTechnique));
            boolean mostly = 2 * heldUp > times;
            // Mostly held up, with nothing to compare it with, is still not knowing.
            enough |= !mostly || comparison.times() >= MIN_TIMES;
            if (mostly && heldUpIn.size() >= MIN_PUZZLES && recentHeldUp > 0 && clearlyMore(comparison)) {
                heldUpBy.add(new Technique(strategy, times, heldUp, own, puzzles, comparison.expected(),
                        heldUpIn.subList(0, Math.min(MAX_EXAMPLES, heldUpIn.size()))));
            }
        }
        return new SolvePatterns(enough, wins, heldUpBy);
    }

    /**
     * Whether a technique held the player up clearly more than others about as hard did on
     * comparable moments: at least {@link #MARGIN} more often, and by more than chance explains.
     */
    private static boolean clearlyMore(Comparison c) {
        return c.times() >= MIN_TIMES && c.rate() - c.expected() >= MARGIN - ROUNDING && c.chance() <= CHANCE;
    }

    /** The player's moments of other techniques about as hard or harder than {@code strategy} ({@link #SIMILAR_COST}), against its own, a side for each group. */
    private static List<Side> sides(StrategyEnum strategy, Map<StrategyEnum, Map<Group, Count>> byTechnique) {
        Map<Group, Count> similar = new HashMap<>();
        byTechnique.forEach((other, groups) -> {
            if (other == strategy || other.getCost() < SIMILAR_COST * strategy.getCost()) return;
            groups.forEach((group, count) -> similar.computeIfAbsent(group, g -> new Count()).add(count));
        });
        List<Side> sides = new ArrayList<>();
        byTechnique.get(strategy).forEach((group, own) -> {
            Count others = similar.getOrDefault(group, new Count());
            sides.add(new Side(own.times, own.heldUp, others.times, others.heldUp));
        });
        return sides;
    }

    /** In one group, how often a technique came up and held the player up, and the same for those it's compared with. */
    record Side(int times, int heldUp, int others, int othersHeldUp) {
    }

    /**
     * A technique against others, group by group: only its moments in groups with
     * {@link #MIN_COMPARABLE} of theirs.
     *
     * @param times    its moments in those groups
     * @param rate     how many of them held the player up (0 to 1)
     * @param expected how many would have, had it gone like the others in the same groups (0 to 1)
     * @param chance   if techniques made no difference, so that the same stalls had fallen on any of a
     *                 group's moments alike, how likely at least this many would fall on this one's
     */
    record Comparison(int times, double rate, double expected, double chance) {

        static Comparison of(List<Side> sides) {
            int times = 0, heldUp = 0;
            double expected = 0;
            // The chance of each number of stalls falling on this technique, over the groups so far.
            double[] spread = {1};
            for (Side side : sides) {
                if (side.others() < MIN_COMPARABLE) continue;
                times += side.times();
                heldUp += side.heldUp();
                expected += side.times() * (double) side.othersHeldUp() / side.others();
                double[] here = shares(side.times() + side.others(), side.heldUp() + side.othersHeldUp(), side.times());
                double[] both = new double[spread.length + here.length - 1];
                for (int i = 0; i < spread.length; i++) {
                    for (int j = 0; j < here.length; j++) both[i + j] += spread[i] * here[j];
                }
                spread = both;
            }
            if (times == 0) return new Comparison(0, 0, 0, 1);
            double chance = 0;
            for (int i = heldUp; i < spread.length; i++) chance += spread[i];
            return new Comparison(times, (double) heldUp / times, expected / times, chance);
        }

        /** With {@code stalls} of {@code all} moments picked at random, the chance that 0, 1, ... of {@code mine} are among them (hypergeometric). */
        private static double[] shares(int all, int stalls, int mine) {
            double[] p = new double[mine + 1];
            for (int k = Math.max(0, stalls + mine - all); k <= Math.min(mine, stalls); k++) {
                p[k] = Math.exp(logChoose(stalls, k) + logChoose(all - stalls, mine - k) - logChoose(all, mine));
            }
            return p;
        }

        private static double logChoose(int n, int k) {
            double sum = 0;
            for (int i = 1; i <= k; i++) sum += Math.log(n - k + i) - Math.log(i);
            return sum;
        }
    }
}
