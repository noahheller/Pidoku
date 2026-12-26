package dev.noahheller.pidokuengine.research;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.strategy.Move;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExtendedSolverTest {

    /** With only the registered strategies, the experiment's solver is the game's solver. */
    @Test
    void withTheRegisteredStrategiesItSolvesLikeTheGame() {
        PidokuRules rules = rules();
        ExtendedSolver solver = new ExtendedSolver(rules, CandidateStrategies.base());
        for (int seed = 1; seed <= 150; seed++) {
            int[][] puzzle = StrategyExperiment.minimalPuzzle(seed);
            SolveTrace trace = new HumanPidokuSolver(rules).solve(puzzle).getSolveTrace();
            ExtendedSolver.Result result = solver.solve(puzzle);
            assertEquals(trace.isSolved(), result.solved(), "seed " + seed);
            assertEquals(trace.getTotalSteps(), result.steps().size(), "seed " + seed);
            assertEquals(trace.getTotalScore(), result.score(), "seed " + seed);
            if (trace.isSolved()) assertEquals(trace.getHardestStrategy().name(), result.hardestName(), "seed " + seed);
        }
    }

    /**
     * Boards from strategy-examples.txt where a Pidoku-only technique is the solver's move. Replays
     * the experiment's solver (every candidate) to the step and checks that move. If candidates or
     * their costs change, rerun the experiment and copy new examples.
     */
    @Test
    void pidokuOnlyTechniquesOnExampleBoards() {
        // A row needs two 5s in three spots, two of which share a box that already has a 5.
        assertStep("302100000055400900000000060056040230000090000401000506900000023005503001000010005", 13,
                "TWIN_SPLIT", Set.of(new int[]{0, 7, 5}));
        // A unit needs two 1s in three spots; a 1 in any of these cells would block two of them.
        assertStep("200500300040000050000003901500500016001000500012100000900140602003060000004010009", 9,
                "TWIN_SQUEEZE", Set.of(new int[]{2, 2, 1}, new int[]{2, 4, 1}, new int[]{2, 7, 1}, new int[]{6, 2, 1}));
        // Two rows need four 1s between them and can only put them in two columns.
        assertStep("602005150059000251001000000000503000000500510090002060006010005021000000000005634", 29,
                "TWIN_X_WING", Set.of(new int[]{3, 8, 1}, new int[]{4, 8, 1}, new int[]{7, 8, 1}));
    }

    private static void assertStep(String givens, int step, String strategy, Set<int[]> expected) {
        PidokuRules rules = rules();
        ExtendedSolver solver = new ExtendedSolver(rules, CandidateStrategies.all());
        SolverSearchState state = SolverSearchState.from(rules, StrategyExperiment.grid(givens));
        for (int k = 0; k < step; k++) solver.next(state).orElseThrow().move().applyTo(state);
        ExtendedSolver.Step next = solver.next(state).orElseThrow();
        assertEquals(strategy, next.entry().name());

        Set<List<Integer>> want = new HashSet<>();
        for (int[] e : expected) want.add(List.of(e[0], e[1], e[2]));
        Set<List<Integer>> got = new HashSet<>();
        Move move = next.move();
        if (move.isPlacement()) {
            BoardPosition p = move.getPosition();
            got.add(List.of(p.getRow(), p.getCol(), move.getValue()));
        } else {
            for (Move.Candidate c : move.getEliminations()) got.add(List.of(c.position().getRow(), c.position().getCol(), c.value()));
        }
        assertEquals(want, got, strategy + " at step " + step);
        assertTrue(next.move().getReason() != null, "the move says why");
    }
}
