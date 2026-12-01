package dev.noahheller.pidokuengine.research;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.generation.PidokuBacktrackSolver;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.Move;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SplittableRandom;
import java.util.TreeMap;

import static dev.noahheller.pidokuengine.PidokuTestSupport.fullSolution;
import static dev.noahheller.pidokuengine.PidokuTestSupport.punchHoles;
import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every move every candidate strategy reports must agree with the known solution, and finding moves
 * must leave the board untouched. Like {@code StrategySoundnessTest}, but the candidates are checked
 * where they matter: on every board where the singles have run out, along solves by the
 * experiment's solver (every candidate available). Two pools: punched puzzles (not always unique,
 * so the check is that the solution survives, which every sound deduction guarantees) and minimal
 * unique puzzles, where today's solver often stalls.
 */
class CandidateStrategySoundnessTest {

    private static final int PUNCHED = 600;
    /** Every puzzle the experiment uses (seeds 1..1000). */
    private static final int MINIMAL = 1000;
    /** Each candidate must report moves on at least this many boards, so the test really exercises it. */
    private static final int MIN_FIRINGS = 3;

    @Test
    void candidatesNeverContradictTheSolution() {
        PidokuRules rules = rules();
        ExtendedSolver solver = new ExtendedSolver(rules, CandidateStrategies.all());
        Map<String, Integer> fired = new TreeMap<>();
        List<String> violations = new ArrayList<>();

        for (long seed = 0; seed < PUNCHED; seed++) {
            int[][] solution = fullSolution(seed);
            run(rules, solver, punchHoles(solution, 50 + (int) (seed % 15), seed), solution, "punched " + seed, fired, violations);
        }
        PidokuBacktrackSolver backtracker = new PidokuBacktrackSolver(rules);
        for (int seed = 1; seed <= MINIMAL; seed++) {
            int[][] solution = backtracker.solve(new int[9][9], new SplittableRandom(seed)).getSolution();
            run(rules, solver, StrategyExperiment.minimalPuzzle(seed), solution, "minimal " + seed, fired, violations);
        }

        System.out.println("Boards where each candidate found moves: " + fired);
        assertTrue(violations.isEmpty(), violations.size() + " unsound deductions:\n  " + String.join("\n  ", violations.subList(0, Math.min(20, violations.size()))));
        for (CandidateStrategies.Entry c : CandidateStrategies.candidates()) {
            assertTrue(fired.getOrDefault(c.name(), 0) >= MIN_FIRINGS, c.name() + " found moves on only "
                    + fired.getOrDefault(c.name(), 0) + " boards; the test doesn't exercise it");
        }
    }

    private static void run(PidokuRules rules, ExtendedSolver solver, int[][] puzzle, int[][] solution, String label,
                            Map<String, Integer> fired, List<String> violations) {
        SolverSearchState state = SolverSearchState.from(rules, puzzle);
        while (!SearchUtils.isSolved(state)) {
            Optional<HumanPidokuSolver.NextMove> registered = HumanPidokuSolver.nextMove(state);
            if (registered.isEmpty() || !registered.get().move().isPlacement()) {
                for (CandidateStrategies.Entry c : CandidateStrategies.candidates()) {
                    String before = snapshot(state);
                    List<Move> moves = c.strategy().findAll(state);
                    if (!before.equals(snapshot(state))) violations.add(c.name() + " changed the board (" + label + ")");
                    if (!moves.isEmpty()) fired.merge(c.name(), 1, Integer::sum);
                    for (Move m : moves) {
                        String v = violation(m, solution);
                        if (v != null) violations.add(c.name() + " (" + label + "): " + v);
                    }
                }
            }
            Optional<ExtendedSolver.Step> step = solver.next(state);
            if (step.isEmpty()) return;
            String v = violation(step.get().move(), solution);
            if (v != null) {
                violations.add(step.get().entry().name() + " applied (" + label + "): " + v);
                return;
            }
            step.get().move().applyTo(state);
        }
    }

    private static String violation(Move move, int[][] solution) {
        if (move.isPlacement()) {
            BoardPosition p = move.getPosition();
            int truth = solution[p.getRow()][p.getCol()];
            return move.getValue() == truth ? null : move + ", solution has " + truth;
        }
        for (Move.Candidate c : move.getEliminations()) {
            if (solution[c.position().getRow()][c.position().getCol()] == c.value()) {
                return "eliminates true digit " + c.value() + " from " + c.position() + " (" + move.getReason() + ")";
            }
        }
        return null;
    }

    private static String snapshot(SolverSearchState state) {
        StringBuilder s = new StringBuilder(Arrays.deepToString(state.toArray()));
        for (int r = 0; r < 9; r++)
            for (int c = 0; c < 9; c++)
                for (int v = 0; v <= 9; v++) s.append(state.isEliminated(r, c, v) ? '1' : '0');
        return s.toString();
    }
}
