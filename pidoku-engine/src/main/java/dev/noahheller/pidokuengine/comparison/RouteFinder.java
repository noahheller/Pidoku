package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.solving.OpenPlacements;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Finds what a digit needed when no single placed it: solves on from the board until its cell is
 * filled, then keeps only the eliminations the cell depended on.
 */
final class RouteFinder {

    /** Most steps the solver takes looking for one cell: enough to fill any board. */
    private static final int MAX_STEPS = 400;

    /** Orders techniques from easiest to hardest. */
    static final Comparator<StrategyEnum> BY_DIFFICULTY =
            Comparator.comparing(StrategyEnum::getTier).thenComparingDouble(StrategyEnum::getCost);

    /**
     * The solver's way to a cell.
     *
     * @param hardest  the hardest technique on it
     * @param placedBy the single that filled the cell
     * @param found    the technique of each elimination the cell depended on, in order
     * @param removed  the candidates each of {@code found} removed
     */
    record Route(StrategyEnum hardest, StrategyEnum placedBy, List<StrategyEnum> found, List<List<Candidate>> removed) {
    }

    /**
     * An elimination on the solver's way to a cell, and the cells it reads: its pattern and every
     * cell of the units it reasons about (an intersection removal needs a digit gone from the rest
     * of its box, not just to be in its pattern).
     */
    private record Elimination(StrategyEnum strategy, List<Candidate> removed, Set<BoardPosition> reads) {
    }

    /** Singles reached the cell: the single that filled it, and the hardest single on the way. */
    private record Reached(StrategyEnum placedBy, StrategyEnum hardest) {
    }

    private final PlayerBoard board;
    private final BoardPosition cell;
    private final long deadline;
    /** Every elimination the solver made on its way to the cell, in order. */
    private final List<Elimination> made = new ArrayList<>();

    private RouteFinder(PlayerBoard board, BoardPosition cell, long deadline) {
        this.board = board;
        this.cell = cell;
        this.deadline = deadline;
    }

    /**
     * The solver's way to {@code cell}, on the player's digits and credited eliminations (not their
     * notes). Null if the solver gets stuck, runs too long or passes the deadline.
     *
     * @param deadline by {@link System#nanoTime}
     */
    static Route find(PlayerBoard board, BoardPosition cell, long deadline) {
        RouteFinder finder = new RouteFinder(board, cell, deadline);
        return finder.solveToCell() ? finder.route() : null;
    }

    /** Solves on until the cell is filled, collecting the eliminations {@link #made}. False if it isn't. */
    private boolean solveToCell() {
        SolverSearchState state = board.withoutNotes();
        for (int step = 0; step < MAX_STEPS && state.isEmpty(cell) && !SearchUtils.isSolved(state); step++) {
            if (System.nanoTime() >= deadline) return false;
            Optional<NextMove> next = HumanPidokuSolver.nextMove(state);
            if (next.isEmpty()) return false;
            Move move = next.get().move();
            if (!move.isPlacement()) {
                Set<BoardPosition> reads = new HashSet<>();
                if (move.getReason() != null) {
                    reads.addAll(move.getReason().cells());
                    for (Unit unit : move.getReason().units()) reads.addAll(unit.cells(state.getRules()));
                }
                made.add(new Elimination(next.get().strategy(), move.getEliminations(), reads));
            }
            move.applyTo(state);
        }
        return !state.isEmpty(cell);
    }

    /** The way to the cell with only the eliminations it needed, or null if singles don't fill it from there. */
    private Route route() {
        boolean[] keep = needed();
        Reached reached = singlesToCell(keep);
        if (reached == null) return null;
        StrategyEnum hardest = reached.hardest();
        List<StrategyEnum> found = new ArrayList<>();
        List<List<Candidate>> removed = new ArrayList<>();
        for (int i = 0; i < made.size(); i++) {
            if (!keep[i]) continue;
            Elimination e = made.get(i);
            if (BY_DIFFICULTY.compare(e.strategy(), hardest) > 0) hardest = e.strategy();
            found.add(e.strategy());
            removed.add(e.removed());
        }
        return new Route(hardest, reached.placedBy(), found, removed);
    }

    /**
     * Which of {@link #made} the cell needed. Leaves each out in turn, latest first, and keeps it out
     * if singles still reach the cell without it, unless a kept one reads cells it cleared. Past the
     * deadline, the ones not tried yet stay in.
     */
    private boolean[] needed() {
        boolean[] keep = new boolean[made.size()];
        Arrays.fill(keep, true);
        for (int i = made.size() - 1; i >= 0 && System.nanoTime() < deadline; i--) {
            if (feedsKept(keep, i)) continue;
            keep[i] = false;
            if (singlesToCell(keep) == null) keep[i] = true;
        }
        return keep;
    }

    /** A kept elimination after {@code i} reads a cell that {@code i} cleared: finding it needed {@code i}. */
    private boolean feedsKept(boolean[] keep, int i) {
        for (int j = i + 1; j < made.size(); j++) {
            if (!keep[j]) continue;
            for (Candidate c : made.get(i).removed()) if (made.get(j).reads().contains(c.position())) return true;
        }
        return false;
    }

    /**
     * Whether singles alone fill the cell on the board with the kept eliminations made: each time,
     * the cell's cheapest single if it has one, else the board's cheapest. Null if they don't.
     */
    private Reached singlesToCell(boolean[] keep) {
        SolverSearchState state = board.withoutNotes();
        for (int i = 0; i < made.size(); i++) {
            if (!keep[i]) continue;
            for (Candidate c : made.get(i).removed()) state.eliminate(c.position().getRow(), c.position().getCol(), c.value());
        }
        StrategyEnum hardest = null;
        while (state.isEmpty(cell)) {
            OpenPlacements open = OpenPlacements.on(state);
            Optional<NextMove> forCell = open.cheapestAt(cell);
            Optional<NextMove> next = forCell.isPresent() ? forCell : open.cheapest();
            if (next.isEmpty()) return null;
            StrategyEnum strategy = next.get().strategy();
            if (hardest == null || BY_DIFFICULTY.compare(strategy, hardest) > 0) hardest = strategy;
            if (forCell.isPresent()) return new Reached(strategy, hardest);
            next.get().move().applyTo(state);
        }
        return null;
    }
}
