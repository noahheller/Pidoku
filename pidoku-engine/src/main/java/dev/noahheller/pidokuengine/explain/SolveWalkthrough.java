package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolveTrace;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * A puzzle's solve as a player can follow it, step by step: the route {@link HumanPidokuSolver}
 * takes (the easiest move each time), every step explained by {@link MoveExplainer}. The API shows
 * it as a puzzle's breakdown once the player has solved it.
 *
 * <p>Most of a solve is singles. The {@linkplain WalkStep#key() key} steps are the ones worth
 * stopping at: the eliminations, the single each run of eliminations opens up, the bottlenecks
 * (when a single could fill a couple of cells at most) and the hardest step.
 *
 * @param steps  in solve order
 * @param solved the solver got to the end; false if the givens break the rules (no steps) or the
 *               puzzle needs guessing (the steps up to there)
 */
public record SolveWalkthrough(List<WalkStep> steps, boolean solved) {

    /**
     * One step of the solve.
     *
     * @param explanation the move, as of the board before it
     * @param cost        how hard it is, as {@link SolveTrace} counts it
     * @param options     cells a single could fill at this point; 0 for an elimination
     * @param emptyBefore empty cells before the step
     * @param notes       the solver's candidates before the step (row-major, bit {@code 1 << digit},
     *                    0 for a filled cell) when the step needs them: an elimination, or a single
     *                    that only earlier eliminations opened up. Null when the digits alone show it
     * @param key         worth stopping at (see the class comment)
     */
    public record WalkStep(Explanation explanation, double cost, int options, int emptyBefore, int[] notes, boolean key) {

        public StrategyEnum strategy() {
            return explanation.strategy();
        }

        public boolean isPlacement() {
            return explanation.isPlacement();
        }

        /**
         * A step taken when a single could fill a couple of cells at most (none, for an elimination),
         * with the board still far from full: a bottleneck, as {@link SolveTrace} counts them.
         */
        public boolean isBottleneck() {
            return bottleneck(options, emptyBefore);
        }
    }

    public SolveWalkthrough {
        steps = List.copyOf(steps);
    }

    /** Walks the solve of {@code givens}. Empty (and not solved) if the givens break the rules. */
    public static SolveWalkthrough of(PidokuRules rules, int[][] givens) {
        SolverSearchState state = SolverSearchState.from(rules, givens);
        if (!state.isValid()) return new SolveWalkthrough(List.of(), false);

        List<Raw> raw = new ArrayList<>();
        while (!SearchUtils.isSolved(state)) {
            Optional<NextMove> next = HumanPidokuSolver.nextMove(state);
            if (next.isEmpty()) return new SolveWalkthrough(finish(raw), false);
            NextMove move = next.get();
            int[] notes = notesOf(state);
            boolean needsNotes = !move.strategy().placesDigits()
                    || !Arrays.equals(notes, notesOf(SolverSearchState.from(rules, state.toArray())));
            raw.add(new Raw(move.explain(state), move.cost(), move.options(), SearchUtils.countEmpty(state), needsNotes ? notes : null));
            move.move().applyTo(state);
        }
        return new SolveWalkthrough(finish(raw), true);
    }

    /** How often each technique came up, cheapest first. */
    public Map<StrategyEnum, Integer> useCounts() {
        Map<StrategyEnum, Integer> counts = new EnumMap<>(StrategyEnum.class);
        for (WalkStep step : steps) counts.merge(step.strategy(), 1, Integer::sum);
        return Collections.unmodifiableMap(counts);
    }

    /** The index of the hardest step (the first, on a tie), or -1 with no steps. */
    public int hardestIndex() {
        return hardestIndex(steps.stream().map(WalkStep::cost).toList());
    }

    /** How many steps were bottlenecks. */
    public int bottlenecks() {
        return (int) steps.stream().filter(WalkStep::isBottleneck).count();
    }

    private record Raw(Explanation explanation, double cost, int options, int emptyBefore, int[] notes) {
    }

    private static List<WalkStep> finish(List<Raw> raw) {
        int hardest = hardestIndex(raw.stream().map(Raw::cost).toList());
        List<WalkStep> steps = new ArrayList<>(raw.size());
        boolean afterElimination = false;
        for (int i = 0; i < raw.size(); i++) {
            Raw r = raw.get(i);
            boolean placement = r.explanation().isPlacement();
            boolean key = !placement || afterElimination || bottleneck(r.options(), r.emptyBefore()) || i == hardest;
            steps.add(new WalkStep(r.explanation(), r.cost(), r.options(), r.emptyBefore(), r.notes(), key));
            afterElimination = !placement;
        }
        return steps;
    }

    private static boolean bottleneck(int options, int emptyBefore) {
        return options <= SolveTrace.BOTTLENECK_OPTIONS && emptyBefore >= SolveTrace.BOTTLENECK_MIN_EMPTY;
    }

    private static int hardestIndex(List<Double> costs) {
        int hardest = -1;
        for (int i = 0; i < costs.size(); i++) {
            if (hardest < 0 || costs.get(i) > costs.get(hardest)) hardest = i;
        }
        return hardest;
    }

    /** The state's candidates, row-major, bit {@code 1 << digit} (0 for a filled cell). */
    static int[] notesOf(SolverSearchState state) {
        int size = state.getSize();
        int[] notes = new int[size * size];
        for (int i = 0; i < notes.length; i++) notes[i] = state.candidateMask(i / size, i % size);
        return notes;
    }
}
