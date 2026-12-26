package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Cuts practice drills out of a puzzle's solve: every step the solver takes is a drill, on the
 * board as it was just before it. The solver always takes the easiest move open, so nothing easier
 * is open on a drill's board.
 *
 * <p>How a board is judged depends on the technique, as it does for a player:
 * <ul>
 *     <li>Singles are found from the digits alone, so a single's drill is judged without notes: its
 *     notes are every candidate the digits leave (the frontend doesn't show them), and its
 *     technique is the easiest move from those. A step where the solver's single only shows up
 *     thanks to eliminations it made earlier isn't a drill: a player looking at the digits
 *     couldn't see it.</li>
 *     <li>Everything else is judged on the solver's notes. From the bare digits a pair or an
 *     intersection is nearly always open, so triples, quads and the wings would never come up.</li>
 * </ul>
 */
public final class DrillExtractor {

    /**
     * Boards with fewer empty cells aren't worth practicing: the last few cells are singles
     * whatever the technique. The same cutoff as a solve's bottlenecks.
     */
    public static final int MIN_EMPTY = SolveTrace.BOTTLENECK_MIN_EMPTY;

    private DrillExtractor() {
    }

    /**
     * Every drill in the puzzle's solve, in solve order. Empty if the givens break the rules. If
     * the solve gets stuck (the puzzle needs guessing), the drills up to that point.
     */
    public static List<Drill> extract(PidokuRules rules, int[][] givens) {
        SolverSearchState state = SolverSearchState.from(rules, givens);
        if (!state.isValid()) return List.of();
        List<Drill> drills = new ArrayList<>();
        for (int step = 0; !SearchUtils.isSolved(state); step++) {
            Optional<NextMove> next = HumanPidokuSolver.nextMove(state);
            if (next.isEmpty()) break;
            if (SearchUtils.countEmpty(state) >= MIN_EMPTY) drillAt(rules, state, next.get().strategy(), step).ifPresent(drills::add);
            next.get().move().applyTo(state);
        }
        return drills;
    }

    /**
     * The drill at one step of a solve, if there is one: {@code solverStrategy} is the solver's
     * easiest move there, {@code state} the solver's board and notes. For a single, the drill is
     * whatever single the digits alone give, if any (see the class comment).
     */
    public static Optional<Drill> drillAt(PidokuRules rules, SolverSearchState state, StrategyEnum solverStrategy, int step) {
        int[][] board = state.toArray();
        int empty = SearchUtils.countEmpty(state);
        if (!solverStrategy.placesDigits()) return Optional.of(new Drill(solverStrategy, board, SearchUtils.notesOf(state), step, empty));
        SolverSearchState digitsOnly = SolverSearchState.from(rules, board);
        return HumanPidokuSolver.nextMove(digitsOnly)
                .filter(next -> next.strategy().placesDigits())
                .map(next -> new Drill(next.strategy(), board, SearchUtils.notesOf(digitsOnly), step, empty));
    }
}
