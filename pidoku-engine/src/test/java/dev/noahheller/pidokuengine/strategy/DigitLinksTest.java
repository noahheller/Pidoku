package dev.noahheller.pidokuengine.strategy;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static dev.noahheller.pidokuengine.PidokuTestSupport.SIZE;
import static dev.noahheller.pidokuengine.PidokuTestSupport.fullSolution;
import static dev.noahheller.pidokuengine.PidokuTestSupport.punchHoles;
import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DigitLinksTest {

    @Test
    void twoCellsInARowCanBothBeFiveUntilTheRowHasOne() {
        PidokuRules rules = rules();
        int[][] solution = fullSolution(3);
        int[][] board = copy(solution);
        for (int col = 0; col < SIZE; col++) board[0][col] = PidokuRules.EMPTY;
        SolverSearchState state = SolverSearchState.from(rules, board);

        List<Integer> fiveColumns = new ArrayList<>();
        for (int col = 0; col < SIZE; col++) if (solution[0][col] == 5) fiveColumns.add(col);
        assertEquals(2, fiveColumns.size());
        BoardPosition a = new BoardPosition(0, fiveColumns.get(0));
        BoardPosition b = new BoardPosition(0, fiveColumns.get(1));
        assertFalse(DigitLinks.weak(state, 5, a, b), "a row that still needs both 5s holds two");

        int other = fiveColumns.get(0) == 0 ? 1 : 0;
        assertTrue(DigitLinks.weak(state, 3, a, new BoardPosition(0, other)), "a digit π has once: any two cells of a row");

        state.place(a, 5);
        for (int col = 0; col < SIZE; col++) {
            if (col == a.getCol() || col == b.getCol()) continue;
            assertTrue(DigitLinks.weak(state, 5, b, new BoardPosition(0, col)), "with one 5 placed, the row has room for one more");
        }
    }

    /**
     * Along human solves of punched puzzles, every strong link has the digit in at least one end and
     * no weak link has it in both, checked against the solution. Also checks the doubled digits
     * need this: some pairs of 1s or 5s in a shared unit both hold the digit, which the classic
     * "cells that see each other" rule would have called impossible.
     */
    @Test
    void linksHoldInTheSolution() {
        PidokuRules rules = rules();
        int twinLinks = 0;
        int sharedUnitPairsBothDoubled = 0;
        for (long seed = 0; seed < 150; seed++) {
            int[][] solution = fullSolution(seed);
            SolverSearchState state = SolverSearchState.from(rules, punchHoles(solution, 50 + (int) (seed % 12), seed));
            while (!SearchUtils.isSolved(state)) {
                for (int digit : rules.getUniqueDigits()) {
                    for (DigitLinks.StrongLink link : DigitLinks.strongLinks(state, digit)) {
                        assertTrue(at(solution, link.a()) == digit || at(solution, link.b()) == digit, "strong link " + link);
                        if (link.twin()) twinLinks++;
                    }
                    List<BoardPosition> spots = new ArrayList<>();
                    for (int r = 0; r < SIZE; r++)
                        for (int c = 0; c < SIZE; c++)
                            if (SearchUtils.isCandidate(state, r, c, digit)) spots.add(new BoardPosition(r, c));
                    for (int i = 0; i < spots.size(); i++) {
                        for (int j = i + 1; j < spots.size(); j++) {
                            BoardPosition a = spots.get(i), b = spots.get(j);
                            boolean bothDigit = at(solution, a) == digit && at(solution, b) == digit;
                            if (DigitLinks.weak(state, digit, a, b)) {
                                assertFalse(bothDigit, "weak link " + a + " " + b + " for " + digit);
                            } else if (bothDigit && shareUnit(rules, a, b)) {
                                sharedUnitPairsBothDoubled++;
                            }
                        }
                    }
                }
                Optional<HumanPidokuSolver.NextMove> next = HumanPidokuSolver.nextMove(state);
                if (next.isEmpty()) break;
                next.get().move().applyTo(state);
            }
        }
        assertTrue(twinLinks > 0, "no twin links seen");
        assertTrue(sharedUnitPairsBothDoubled > 0, "no case where two cells in a unit both hold a 1 or 5");
    }

    private static boolean shareUnit(PidokuRules rules, BoardPosition a, BoardPosition b) {
        return a.getRow() == b.getRow() || a.getCol() == b.getCol()
                || rules.boxIndex(a.getRow(), a.getCol()) == rules.boxIndex(b.getRow(), b.getCol());
    }

    private static int at(int[][] grid, BoardPosition p) {
        return grid[p.getRow()][p.getCol()];
    }

    private static int[][] copy(int[][] grid) {
        int[][] out = new int[grid.length][];
        for (int i = 0; i < grid.length; i++) out[i] = grid[i].clone();
        return out;
    }
}
