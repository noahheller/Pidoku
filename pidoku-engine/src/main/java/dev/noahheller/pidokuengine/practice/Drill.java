package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

/**
 * A "find the move" board for practising one technique: a puzzle part-way through its solve, with
 * the notes the solver had by then, where the easiest move left needs {@code strategy}. Made by
 * {@link DrillExtractor}.
 *
 * <p>The notes are part of the drill. Most techniques past the pairs only come up once easier
 * eliminations have been made, so the board shows those already done, as a solver's pencil marks.
 * A single's notes are just what the digits leave, since singles are found from the digits.
 *
 * @param strategy the technique the board needs
 * @param board    the digits, {@code board[row][col]}, {@link PidokuRules#EMPTY} for empty
 * @param notes    each cell's candidates, row-major, bit {@code 1 << digit} per candidate; 0 for a
 *                 filled cell (the encoding the frontend's notes and hints use)
 * @param step     the solver step of its puzzle the board was taken at (0-based); with the puzzle,
 *                 it identifies the drill
 * @param empty    how many cells are empty
 */
public record Drill(StrategyEnum strategy, int[][] board, int[] notes, int step, int empty) {

    /** The board as the player sees it. */
    public SolverSearchState state(PidokuRules rules) {
        return state(rules, board, notes);
    }

    /**
     * A board's digits with only the candidates its notes keep. A candidate the notes have that the
     * digits rule out stays ruled out: notes can't bring one back.
     *
     * @throws IllegalArgumentException if {@code notes} isn't one mask per cell
     */
    public static SolverSearchState state(PidokuRules rules, int[][] board, int[] notes) {
        int size = rules.getSize();
        if (notes.length != size * size) throw new IllegalArgumentException("Need " + size * size + " notes");
        SolverSearchState state = SolverSearchState.from(rules, board);
        for (int row = 0; row < size; row++) {
            for (int col = 0; col < size; col++) {
                if (!state.isEmpty(row, col)) continue;
                for (int digit : rules.getUniqueDigits()) {
                    if ((notes[row * size + col] & (1 << digit)) == 0) state.eliminate(row, col, digit);
                }
            }
        }
        return state;
    }

    /** Each cell's candidates on the board, in {@link #notes()}'s encoding. */
    public static int[] notesOf(SolverSearchState state) {
        int size = state.getSize();
        int[] notes = new int[size * size];
        for (int i = 0; i < notes.length; i++) notes[i] = state.candidateMask(i / size, i % size);
        return notes;
    }
}
