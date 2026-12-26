package dev.noahheller.pidokuengine.solving;

import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.utils.ArrayUtils;


/** A puzzle, with its solve or its solution. Never changes: grids are copied on the way in and out. */
public class PidokuPuzzle {
    private final int[][] puzzle;
    private final SolveTrace solveTrace;
    private final int[][] solution;

    public PidokuPuzzle(int[][] puzzle, SolveTrace solveTrace) {
        this.puzzle = ArrayUtils.copy(puzzle);
        this.solveTrace = solveTrace;
        // Only a finished solve has a solution; a partial grid would look like one.
        this.solution = solveTrace.isSolved() ? solveTrace.reconstructSolution(puzzle) : null;
    }

    public PidokuPuzzle(int[][] puzzle, int[][] solution) {
        this.puzzle = ArrayUtils.copy(puzzle);
        this.solution = ArrayUtils.copy(solution);
        this.solveTrace = null;
    }

    public int[][] getPuzzle() {
        return ArrayUtils.copy(puzzle);
    }

    /** The version of the engine that made this puzzle; see {@link PidokuEngine#VERSION}. */
    public String getEngineVersion() {
        return PidokuEngine.VERSION;
    }

    /** The human solver's solve, or null for a puzzle that only has its solution. */
    public SolveTrace getSolveTrace() {
        return solveTrace;
    }

    /** The full solution, or null if the solver couldn't finish (needs guessing, or invalid givens). */
    public int[][] getSolution() {
        return solution == null ? null : ArrayUtils.copy(solution);
    }
}
