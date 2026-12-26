package dev.noahheller.pidokuengine.generation;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.PidokuBacktrackSolver;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.utils.ArrayUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Builds a puzzle for a difficulty profile from a solved grid. Every stage prefers the
 * accepted puzzle whose score is closest to the profile's target, so puzzles land in
 * the middle of their difficulty window rather than at its hardest edge.
 */
public class HumanPidokuGenerator implements PidokuGenerator {

    private static final int GREEDY_PASSES = 6;
    private static final int SWAP_ITERATIONS = 300;

    private final PidokuBacktrackSolver solver;
    private final HumanPidokuSolver humanSolver;

    public HumanPidokuGenerator(PidokuRules rules, PidokuBacktrackSolver solver) {
        this.solver = solver;
        this.humanSolver = new HumanPidokuSolver(rules);
    }

    @Override
    public PidokuPuzzle buildPuzzle(int[][] solution, DifficultyProfile profile, RandomGenerator random) {
        int size = solution.length;
        int total = size * size;

        Candidate best = null;

        for (int pass = 0; pass < GREEDY_PASSES; pass++) {
            List<Integer> indices = new ArrayList<>(total);
            for (int i = 0; i < total; i++) indices.add(i);
            Collections.shuffle(indices, random);

            Candidate candidate = greedyReduce(ArrayUtils.copy(solution), indices, size, profile);
            if (candidate != null && (best == null || candidate.distance() < best.distance())) {
                best = candidate;
            }
        }

        if (best == null) return null;

        return swapRefine(best, solution, profile, random).solved();
    }

    /** A puzzle the human solver has solved, with how far its score is from the profile's target. */
    private record Candidate(PidokuPuzzle solved, long distance) {

        SolveTrace trace() {
            return solved.getSolveTrace();
        }
    }

    /**
     * {@code grid} with its solve, or null if it breaks a rule every puzzle on the way must keep,
     * whether or not the profile accepts it: one solution, reachable with human strategies alone,
     * none of them above the profile's ceiling.
     */
    private Candidate candidate(int[][] grid, DifficultyProfile profile) {
        // Before the human solver, because the backtracker rejects ambiguous boards much faster.
        if (solver.countSolutions(grid) != 1) return null;
        PidokuPuzzle solved = humanSolver.solve(grid);
        SolveTrace trace = solved.getSolveTrace();
        if (!trace.isSolved() || !profile.withinCeiling(trace)) return null;
        return new Candidate(solved, profile.distanceToTarget(trace.getTotalScore()));
    }

    /**
     * Removes cells from {@code puzzle} in the order given by {@code indices}.
     * A cell is removed only when:
     *   1. the puzzle remains uniquely solvable, AND
     *   2. the human solver can still solve it without guessing, AND
     *   3. the hardest strategy required does not exceed the profile's ceiling.
     * Returns the accepted intermediate puzzle closest to the profile's target score,
     * or null if the profile never accepted any intermediate state.
     */
    private Candidate greedyReduce(int[][] puzzle, List<Integer> indices, int size, DifficultyProfile profile) {
        Candidate bestAccepted = null;
        int clues = countClues(puzzle);

        for (int index : indices) {
            // Clues only go down, so once another removal would drop below the profile's
            // minimum, no later state can be accepted.
            if (clues - 1 < profile.minClues) break;

            int row = index / size;
            int col = index % size;
            int saved = puzzle[row][col];
            if (saved == 0) continue;

            puzzle[row][col] = 0;

            Candidate candidate = candidate(puzzle, profile);
            if (candidate == null) {
                puzzle[row][col] = saved;
                continue;
            }

            // The removal is kept even when the profile doesn't accept this state, because
            // further removals may bring the score back into the acceptable window.
            clues--;
            if (profile.accepts(candidate.trace(), clues) && (bestAccepted == null || candidate.distance() < bestAccepted.distance())) {
                bestAccepted = candidate;
            }
        }

        return bestAccepted;
    }

    private static int countClues(int[][] puzzle) {
        int clues = 0;
        for (int[] row : puzzle) {
            for (int value : row) {
                if (value != 0) clues++;
            }
        }
        return clues;
    }

    /**
     * Tries to move {@code start}'s score toward the profile's target by swapping a
     * revealed cell for a hidden one (the hidden cell's value is taken from
     * {@code solution}). A swap is kept whenever:
     *   1. the puzzle after the swap has a unique solution,
     *   2. the human solver can solve it without guessing,
     *   3. the hardest strategy stays within the ceiling, AND
     *   4. the profile accepts the result AND it is no farther from the target.
     *
     * Swapping keeps the clue count constant, so this phase navigates the space
     * of puzzles with the same sparsity as the greedy result. Equal-distance swaps
     * are kept so the search can drift across plateaus.
     */
    private Candidate swapRefine(Candidate start, int[][] solution, DifficultyProfile profile, RandomGenerator random) {
        int size = solution.length;
        Candidate current = start;

        List<int[]> hiddenCells = new ArrayList<>();
        List<int[]> revealedCells = new ArrayList<>();

        for (int iter = 0; iter < SWAP_ITERATIONS && current.distance() > 0; iter++) {
            hiddenCells.clear();
            revealedCells.clear();
            int[][] grid = current.solved().getPuzzle();
            for (int r = 0; r < size; r++) {
                for (int c = 0; c < size; c++) {
                    if (grid[r][c] == 0) {
                        hiddenCells.add(new int[]{r, c});
                    } else {
                        revealedCells.add(new int[]{r, c});
                    }
                }
            }

            if (hiddenCells.isEmpty() || revealedCells.isEmpty()) break;

            int[] toReveal = hiddenCells.get(random.nextInt(hiddenCells.size()));
            int[] toHide   = revealedCells.get(random.nextInt(revealedCells.size()));

            // The grid is a copy, so current's stays as it was.
            grid[toReveal[0]][toReveal[1]] = solution[toReveal[0]][toReveal[1]];
            grid[toHide[0]][toHide[1]]     = 0;

            Candidate candidate = candidate(grid, profile);
            if (candidate == null) continue;

            int clues = size * size - candidate.trace().getPlacementCount();
            if (profile.accepts(candidate.trace(), clues) && candidate.distance() <= current.distance()) {
                current = candidate;
            }
        }

        // Every candidate kept (the greedy result included) was accepted, so this one is too.
        return current;
    }
}
