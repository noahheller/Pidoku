package dev.noahheller.pidokuengine.research;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.DifficultyScorer;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.ChainStrategy;
import dev.noahheller.pidokuengine.strategy.Move;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * {@link dev.noahheller.pidokuengine.generation.HumanPidokuSolver}'s rule over any list of
 * strategies: the cheapest placement if there is one, otherwise the first elimination in cost
 * order. With only the registered strategies it makes exactly the same moves.
 */
final class ExtendedSolver {

    record Step(CandidateStrategies.Entry entry, Move move, double cost, int options, int links, boolean twinLink) {
    }

    record Result(boolean solved, List<Step> steps, int initialEmpty) {

        int score() {
            List<Double> costs = steps.stream().map(Step::cost).toList();
            List<Integer> options = steps.stream().map(Step::options).toList();
            int placements = (int) steps.stream().filter(s -> s.move().isPlacement()).count();
            return DifficultyScorer.score(costs, options, initialEmpty, placements);
        }

        /**
         * The step whose strategy costs most (the first, on a tie), as {@code SolveTrace} picks it:
         * by the strategy's cost, not the step's (which adds ×1.5 for placing a 1 or 5). The
         * registered strategies' tiers rise with their costs, so this matches its tier-then-cost rule.
         */
        Step hardest() {
            Step hardest = null;
            for (Step s : steps) if (hardest == null || s.entry().cost() > hardest.entry().cost()) hardest = s;
            return hardest;
        }

        String hardestName() {
            Step h = hardest();
            return h == null ? "(none)" : h.entry().name();
        }
    }

    private final PidokuRules rules;
    private final List<CandidateStrategies.Entry> entries;

    ExtendedSolver(PidokuRules rules, List<CandidateStrategies.Entry> entries) {
        this.rules = rules;
        this.entries = entries.stream().sorted(Comparator.comparingDouble(CandidateStrategies.Entry::cost)).toList();
    }

    Result solve(int[][] givens) {
        SolverSearchState state = SolverSearchState.from(rules, givens);
        int initialEmpty = SearchUtils.countEmpty(state);
        List<Step> steps = new ArrayList<>();
        if (!state.isValid()) return new Result(false, steps, initialEmpty);
        while (!SearchUtils.isSolved(state)) {
            Optional<Step> step = next(state);
            if (step.isEmpty()) return new Result(false, steps, initialEmpty);
            step.get().move().applyTo(state);
            steps.add(step.get());
        }
        return new Result(true, steps, initialEmpty);
    }

    /** The move this solver would make next, without making it. */
    Optional<Step> next(SolverSearchState state) {
        Step best = null;
        Set<BoardPosition> placeable = new HashSet<>();
        for (CandidateStrategies.Entry e : entries) {
            if (!e.placesDigits()) continue;
            for (Move move : e.strategy().findAll(state)) {
                placeable.add(move.getPosition());
                double cost = e.base() != null ? DifficultyScorer.moveCost(e.base(), move, rules) : e.cost();
                if (best == null || cost < best.cost()) best = new Step(e, move, cost, 0, 0, false);
            }
        }
        if (best != null) return Optional.of(new Step(best.entry(), best.move(), best.cost(), placeable.size(), 0, false));

        for (CandidateStrategies.Entry e : entries) {
            if (e.placesDigits()) continue;
            if (e.strategy() instanceof ChainStrategy chains) {
                List<ChainStrategy.Chain> found = chains.findChains(state);
                if (found.isEmpty()) continue;
                ChainStrategy.Chain first = found.getFirst();
                return Optional.of(new Step(e, first.move(), e.cost(), 0, first.links(), first.twinLink()));
            }
            List<Move> moves = e.strategy().findAll(state);
            if (moves.isEmpty()) continue;
            return Optional.of(new Step(e, moves.getFirst(), e.cost(), 0, 0, false));
        }
        return Optional.empty();
    }
}
