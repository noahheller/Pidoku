package dev.noahheller.pidokuengine.solving;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Every move open on a board that places a digit (the singles and the twin split), as of when it was
 * looked at. Of moves that cost the same, the cheapest is the first one found: strategies in
 * {@link StrategyEnum}'s order, and each one's moves in the order it finds them.
 */
public final class OpenPlacements {

    /** One strategy's moves, as it returned them. */
    private record Found(StrategyEnum strategy, List<Move> moves) {
    }

    private final PidokuRules rules;
    private final List<Found> found;
    private final int cells;

    private OpenPlacements(PidokuRules rules, List<Found> found, int cells) {
        this.rules = rules;
        this.found = found;
        this.cells = cells;
    }

    /** Looks for them on {@code state}, which isn't changed. */
    public static OpenPlacements on(SolverSearchState state) {
        List<Found> found = new ArrayList<>();
        Set<BoardPosition> cells = new HashSet<>();
        for (StrategyEnum strategy : StrategyEnum.values()) {
            if (!strategy.placesDigits()) continue;
            List<Move> moves = strategy.getStrategy().findAll(state);
            for (Move move : moves) cells.add(move.getPosition());
            found.add(new Found(strategy, moves));
        }
        return new OpenPlacements(state.getRules(), found, cells.size());
    }

    /** How many cells they could fill: fewer than there are moves when a cell can be found more than one way. */
    public int cells() {
        return cells;
    }

    /** The easiest of them, or empty if there are none. */
    public Optional<NextMove> cheapest() {
        return cheapest(move -> true);
    }

    /** The easiest that fills {@code cell}, whatever the digit. */
    public Optional<NextMove> cheapestAt(BoardPosition cell) {
        return cheapest(move -> move.getPosition().equals(cell));
    }

    /** The easiest that puts {@code digit} in {@code cell}. */
    public Optional<NextMove> cheapestFor(BoardPosition cell, int digit) {
        return cheapest(move -> move.getValue() == digit && move.getPosition().equals(cell));
    }

    // Generation comes here at every step of every solve, so it makes no object per move.
    private Optional<NextMove> cheapest(Predicate<Move> wanted) {
        StrategyEnum strategy = null;
        Move best = null;
        double bestCost = Double.MAX_VALUE;
        for (Found f : found) {
            for (Move move : f.moves()) {
                double cost = DifficultyScorer.moveCost(f.strategy(), move, rules);
                if (cost < bestCost && wanted.test(move)) {
                    strategy = f.strategy();
                    best = move;
                    bestCost = cost;
                }
            }
        }
        return best == null ? Optional.empty() : Optional.of(new NextMove(strategy, best, bestCost, cells));
    }
}
