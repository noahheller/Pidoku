package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.List;
import java.util.Optional;

/**
 * Checks a player's answer to a {@link Drill}. Any move the drill's technique finds on the board
 * counts, not only the one the solver would pick. For an elimination, removing some of a move's
 * candidates is enough: it shows the player found the pattern.
 */
public final class DrillGrader {

    public enum Verdict {
        /** A move the drill's technique makes. */
        CORRECT,
        /** True (the right digit, or candidates that really can go), but not by the drill's technique. */
        NOT_THIS_TECHNIQUE,
        /** A digit that isn't the solution's, or a candidate removed that is the cell's answer. */
        WRONG
    }

    /** What the player did on the board. */
    public sealed interface Answer permits Place, Remove {
    }

    /** Put {@code digit} in {@code cell}. */
    public record Place(BoardPosition cell, int digit) implements Answer {
    }

    /** Removed these candidates. Each must be a candidate on the board as it is. */
    public record Remove(List<Move.Candidate> candidates) implements Answer {

        public Remove {
            candidates = List.copyOf(candidates);
        }
    }

    /** @param move for {@link Verdict#CORRECT}, the technique's whole move the answer is part of; null otherwise */
    public record Result(Verdict verdict, Move move) {
    }

    private DrillGrader() {
    }

    /**
     * @param state    the drill's board ({@code SolverSearchState.from} its digits)
     * @param solution the puzzle's solution, {@code solution[row][col]}
     * @throws IllegalArgumentException if a placement is in a filled cell, or a removal is empty
     *                                  or takes out something that isn't a candidate on the board
     */
    public static Result grade(SolverSearchState state, StrategyEnum strategy, int[][] solution, Answer answer) {
        List<Move> moves = strategy.getStrategy().findAll(state);
        return switch (answer) {
            case Place(BoardPosition cell, int digit) -> {
                if (!state.isEmpty(cell)) throw new IllegalArgumentException(cell + " isn't empty");
                Optional<Move> match = moves.stream()
                        .filter(m -> m.isPlacement() && m.getPosition().equals(cell) && m.getValue() == digit)
                        .findFirst();
                if (match.isPresent()) yield new Result(Verdict.CORRECT, match.get());
                yield new Result(solution[cell.getRow()][cell.getCol()] == digit ? Verdict.NOT_THIS_TECHNIQUE : Verdict.WRONG, null);
            }
            case Remove(List<Move.Candidate> candidates) -> {
                if (candidates.isEmpty()) throw new IllegalArgumentException("Nothing removed");
                for (Move.Candidate c : candidates) {
                    if (!SearchUtils.isCandidate(state, c.position(), c.value())) {
                        throw new IllegalArgumentException(c.value() + " isn't a candidate in " + c.position());
                    }
                }
                if (candidates.stream().anyMatch(c -> solution[c.position().getRow()][c.position().getCol()] == c.value())) {
                    yield new Result(Verdict.WRONG, null);
                }
                Optional<Move> match = moves.stream()
                        .filter(m -> !m.isPlacement() && m.getEliminations().containsAll(candidates))
                        .findFirst();
                yield match.map(m -> new Result(Verdict.CORRECT, m))
                        .orElseGet(() -> new Result(Verdict.NOT_THIS_TECHNIQUE, null));
            }
        };
    }

    /**
     * The move to show when the player gives up: the solver's own next move when it's the drill's
     * technique, else the first move the technique finds. Empty only if the technique no longer
     * applies to the board (an engine change since the drill was made).
     */
    public static Optional<Move> modelMove(SolverSearchState state, StrategyEnum strategy) {
        Optional<Move> solvers = HumanPidokuSolver.nextMove(state)
                .filter(next -> next.strategy() == strategy)
                .map(NextMove::move);
        if (solvers.isPresent()) return solvers;
        return strategy.getStrategy().findAll(state).stream().findFirst();
    }
}
