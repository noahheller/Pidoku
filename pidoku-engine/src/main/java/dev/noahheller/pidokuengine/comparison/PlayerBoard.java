package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Context;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.solving.OpenPlacements;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;

import java.util.List;
import java.util.Optional;

/**
 * The board just before one of the player's moves, as they had it. Nothing changes its arrays once it's made.
 *
 * @param digits   their correct digits, with the puzzle's
 * @param credited the eliminations credited to them by then (always true: the strategies only rule
 *                 out digits that aren't the solution's)
 * @param notes    their notes (row-major, bit {@code 1 << digit}), or null when there are none to go
 *                 by. For a digit after a hint, the ones from before the hint
 * @param written  every digit they had written, wrong ones too
 */
record PlayerBoard(PidokuRules rules, int[][] solution, int[][] digits, List<Candidate> credited, int[] notes, WrittenDigits written) {

    PlayerBoard withNotes(int[] notes) {
        return new PlayerBoard(rules, solution, digits, credited, notes, written);
    }

    /** A fresh search state with their digits, less the eliminations credited to them. Their notes play no part. */
    SolverSearchState withoutNotes() {
        SolverSearchState state = SolverSearchState.from(rules, digits);
        for (Candidate c : credited) state.eliminate(c.position().getRow(), c.position().getCol(), c.value());
        return state;
    }

    /**
     * {@link #withoutNotes()}, less what their notes leave out (when there are notes, and only in cells
     * whose notes still have the cell's digit: leaving that out is a slip of theirs, not a deduction).
     */
    SolverSearchState asNoted() {
        SolverSearchState state = withoutNotes();
        if (notes == null) return state;
        int size = rules.getSize();
        for (int cell = 0; cell < notes.length; cell++) {
            int row = cell / size, col = cell % size;
            if (notes[cell] == 0 || digits[row][col] != PidokuRules.EMPTY || (notes[cell] & (1 << solution[row][col])) == 0) continue;
            int left = state.candidateMask(row, col) & ~notes[cell];
            for (int d = 1; d < 32; d++) if ((left & (1 << d)) != 0) state.eliminate(row, col, d);
        }
        return state;
    }

    /** What a board offers: its cheapest single, or with none, the solver's next elimination. */
    static Context offered(SolverSearchState state) {
        return offered(state, OpenPlacements.on(state));
    }

    /** {@link #offered(SolverSearchState)}, with the placements open on {@code state} already found. */
    static Context offered(SolverSearchState state, OpenPlacements open) {
        Optional<NextMove> cheapest = open.cheapest();
        if (cheapest.isEmpty()) {
            return new Context(HumanPidokuSolver.nextMove(state).map(NextMove::strategy).orElse(null), -1, PidokuRules.EMPTY, 0);
        }
        Move move = cheapest.get().move();
        return new Context(cheapest.get().strategy(), move.getPosition().index(state.getSize()), move.getValue(), open.cells());
    }
}
