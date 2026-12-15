package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.searching.DifficultyScorer;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.utils.ArrayUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * A player's solve set against the engine's: for each digit they wrote, what the board needed for
 * it at that moment, and tips from the positions where they spent longest.
 *
 * <p>The board is the player's correct digits at the time (a wrong digit still on the board rules
 * nothing out), plus the eliminations they must already have found. Players make eliminations in
 * their heads, so they're never on the board; instead, when a digit needed one, the solver's
 * eliminations on the way to it are credited to the player and carried on to later digits. That
 * way a naked pair that opens up three cells counts once, as it does for the solver, and the three
 * digits after it are the singles they are.
 *
 * <ul>
 *     <li>A correct digit a single places straight away is that single ({@code direct}).</li>
 *     <li>Otherwise the solver works on from that board until it fills the cell. The digit is
 *     labelled with the hardest technique it took on the way, the single that filled the cell is
 *     {@code placedBy}, and its eliminations are {@code found}: credited here, carried on.</li>
 *     <li>A wrong digit is labelled with the move the board needed then.</li>
 * </ul>
 *
 * <p>So a player's technique counts ({@code placedBy} and {@code found} over their correct digits)
 * mean what the solver's step counts mean: one per digit placed, one per elimination.
 *
 * <p>Most digits are singles, found from one look at the board. The rest run the solver, which is
 * bounded by {@code budget}: past it, a digit's technique is left unknown (null).
 *
 * @param moves        the player's digits and erases, in order
 * @param withinBudget every digit was analysed before the budget ran out
 * @param tips         the easiest move open at the player's longest thinks, longest first (see {@link Tip})
 */
public record SolveComparison(List<Analysed> moves, boolean withinBudget, List<Tip> tips) {

    /**
     * One thing the player did, or a {@link #RESUMED} marker.
     *
     * @param t     the game clock (ms) when they did it
     * @param cell  row-major index, or {@link #RESUMED}
     * @param digit the digit written, or 0 for an erase (and for a marker)
     */
    public record Placement(long t, int cell, int digit) {

        /**
         * The cell of a marker where the player's clock picked up again after play the log doesn't
         * have (on another device, before logging began) or a restart. It isn't a move: the next
         * digit's think is timed from it rather than from the digit before.
         */
        public static final int RESUMED = -1;

        public static Placement resumed(long t) {
            return new Placement(t, RESUMED, PidokuRules.EMPTY);
        }

        public boolean isResumed() {
            return cell == RESUMED;
        }

        public boolean isErase() {
            return !isResumed() && digit == PidokuRules.EMPTY;
        }
    }

    /**
     * A placement and what the board needed for it.
     *
     * @param technique for a correct digit, the technique that placed it, or the hardest the solver
     *                  needed to reach it; for a wrong one, the move the board needed; null for an
     *                  erase, a digit written again, or once the budget ran out
     * @param direct    a correct digit a single placed straight away, on the board as it was
     * @param thinkMs   time since the previous placement or {@link Placement#RESUMED} marker (or since the start, for the first)
     * @param placedBy  for a correct digit new to the board, the single that filled its cell; null otherwise
     * @param found     the eliminations credited to this digit, one technique per elimination, in order
     */
    public record Analysed(Placement placement, boolean correct, StrategyEnum technique, boolean direct, long thinkMs,
                           StrategyEnum placedBy, List<StrategyEnum> found) {

        public Analysed {
            found = List.copyOf(found);
        }
    }

    /**
     * Where the player spent longest, and what they could have looked for: the easiest move the
     * board offered just before {@code move}, on the board as they had it (their digits and the
     * eliminations credited so far).
     *
     * @param move        index into {@code moves} of the digit the long think came before
     * @param strategy    the easiest move's technique
     * @param explanation it, as a player can follow it
     * @param options     how many singles were open then (0 when the move is an elimination)
     * @param notes       the candidates then (row-major, bit {@code 1 << digit}) when the move needs
     *                    them: an elimination, or eliminations already credited; else null
     * @param sameCell    the move fills the cell the player went on to fill (with its digit)
     * @param easier      the move is easier than what the player's digit needed
     */
    public record Tip(int move, StrategyEnum strategy, Explanation explanation, int options, int[] notes,
                      boolean sameCell, boolean easier) {
    }

    /** Most steps the solver takes looking for one cell: enough to fill any board. */
    private static final int MAX_STEPS_PER_CELL = 400;
    /** Tips given, at most. */
    static final int MAX_TIPS = 3;
    /** A think gets a tip only when it's this many times the player's usual (median) think... */
    static final int TIP_FACTOR = 2;
    /** ...and at least this long. */
    static final long TIP_MIN_MS = 15_000;

    private static final Comparator<StrategyEnum> HARDER =
            Comparator.comparing(StrategyEnum::getTier).thenComparingDouble(StrategyEnum::getCost);

    /** The board just before a move: the correct digits, and how many credited eliminations applied. */
    private record Position(int[][] board, int facts) {
    }

    /**
     * @param givens    the puzzle
     * @param solution  its solution
     * @param placements what the player did, in order (validated by the caller); {@link Placement#RESUMED}
     *                   markers only reset the think clock and aren't in {@code moves}
     * @param budget    time allowed for the solver runs, all together
     */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, Duration budget) {
        int size = rules.getSize();
        long deadline = System.nanoTime() + budget.toNanos();
        // The player's correct digits so far, and the eliminations credited to them (always true:
        // the strategies only rule out digits that aren't the solution's).
        int[][] board = ArrayUtils.copy(givens);
        List<Candidate> facts = new ArrayList<>();
        List<Analysed> moves = new ArrayList<>(placements.size());
        List<Position> positions = new ArrayList<>(placements.size());
        boolean withinBudget = true;
        long previous = 0;
        for (Placement p : placements) {
            if (p.isResumed()) {
                previous = Math.max(previous, p.t());
                continue;
            }
            int row = p.cell() / size, col = p.cell() % size;
            long thinkMs = Math.max(0, p.t() - previous);
            previous = p.t();
            positions.add(new Position(ArrayUtils.copy(board), facts.size()));
            if (p.isErase()) {
                // Erasing a correct digit takes it off the board; erasing a wrong one changes nothing judged.
                if (givens[row][col] == PidokuRules.EMPTY) board[row][col] = PidokuRules.EMPTY;
                moves.add(new Analysed(p, false, null, false, thinkMs, null, List.of()));
                continue;
            }
            boolean correct = solution[row][col] == p.digit();
            if (!correct) {
                StrategyEnum needed = HumanPidokuSolver.nextMove(state(rules, board, facts, facts.size()))
                        .map(NextMove::strategy).orElse(null);
                moves.add(new Analysed(p, false, needed, false, thinkMs, null, List.of()));
                // Written over a correct digit, it takes that digit off the board, as an erase does.
                if (givens[row][col] == PidokuRules.EMPTY) board[row][col] = PidokuRules.EMPTY;
                continue;
            }
            if (board[row][col] == p.digit()) {
                // Written again (after an undo, say): nothing new to judge.
                moves.add(new Analysed(p, true, null, true, thinkMs, null, List.of()));
                continue;
            }
            SolverSearchState now = state(rules, board, facts, facts.size());
            Optional<StrategyEnum> single = directSingle(now, row, col, p.digit());
            if (single.isPresent()) {
                moves.add(new Analysed(p, true, single.get(), true, thinkMs, single.get(), List.of()));
            } else if (System.nanoTime() < deadline) {
                Route route = routeTo(now, row, col, deadline);
                if (route == null) {
                    // Stuck, or the budget ran out on the way.
                    if (System.nanoTime() >= deadline) withinBudget = false;
                    moves.add(new Analysed(p, true, null, false, thinkMs, null, List.of()));
                } else {
                    facts.addAll(route.eliminated());
                    moves.add(new Analysed(p, true, route.hardest(), false, thinkMs, route.placedBy(), route.found()));
                }
            } else {
                withinBudget = false;
                moves.add(new Analysed(p, true, null, false, thinkMs, null, List.of()));
            }
            board[row][col] = p.digit();
        }
        return new SolveComparison(moves, withinBudget, tips(rules, moves, positions, facts));
    }

    /** The board as the player had it: their digits, less the first {@code count} credited eliminations. */
    private static SolverSearchState state(PidokuRules rules, int[][] board, List<Candidate> facts, int count) {
        SolverSearchState state = SolverSearchState.from(rules, board);
        for (int i = 0; i < count; i++) {
            Candidate c = facts.get(i);
            state.eliminate(c.position().getRow(), c.position().getCol(), c.value());
        }
        return state;
    }

    /** The cheapest single that puts {@code digit} in the cell on this board, if one does. */
    private static Optional<StrategyEnum> directSingle(SolverSearchState state, int row, int col, int digit) {
        PidokuRules rules = state.getRules();
        BoardPosition cell = new BoardPosition(row, col);
        StrategyEnum best = null;
        double bestCost = Double.MAX_VALUE;
        for (StrategyEnum strategy : StrategyEnum.values()) {
            if (!strategy.placesDigits()) continue;
            for (Move move : strategy.getStrategy().findAll(state)) {
                if (!move.getPosition().equals(cell) || move.getValue() != digit) continue;
                double cost = DifficultyScorer.moveCost(strategy, move, rules);
                if (cost < bestCost) {
                    best = strategy;
                    bestCost = cost;
                }
            }
        }
        return Optional.ofNullable(best);
    }

    /**
     * The solver's way to a cell: the hardest technique on it, the single that filled the cell, and
     * the eliminations it made (each one's technique, and every candidate removed).
     */
    private record Route(StrategyEnum hardest, StrategyEnum placedBy, List<StrategyEnum> found, List<Candidate> eliminated) {
    }

    /**
     * Solves on from the board (changing it) until the cell is filled. Null if the solver gets
     * stuck, runs too long or passes the deadline.
     */
    private static Route routeTo(SolverSearchState state, int row, int col, long deadline) {
        StrategyEnum hardest = null;
        StrategyEnum placedBy = null;
        List<StrategyEnum> found = new ArrayList<>();
        List<Candidate> eliminated = new ArrayList<>();
        for (int step = 0; step < MAX_STEPS_PER_CELL && state.isEmpty(row, col) && !SearchUtils.isSolved(state); step++) {
            if (System.nanoTime() >= deadline) return null;
            Optional<NextMove> next = HumanPidokuSolver.nextMove(state);
            if (next.isEmpty()) return null;
            StrategyEnum strategy = next.get().strategy();
            Move move = next.get().move();
            if (hardest == null || HARDER.compare(strategy, hardest) > 0) hardest = strategy;
            if (move.isPlacement()) {
                if (move.getPosition().getRow() == row && move.getPosition().getCol() == col) placedBy = strategy;
            } else {
                found.add(strategy);
                eliminated.addAll(move.getEliminations());
            }
            move.applyTo(state);
        }
        return state.isEmpty(row, col) ? null : new Route(hardest, placedBy, found, eliminated);
    }

    /**
     * The easiest move open before each of the player's longest thinks: at most {@link #MAX_TIPS},
     * each at least {@link #TIP_FACTOR} times their median think and {@link #TIP_MIN_MS}, longest first.
     */
    private static List<Tip> tips(PidokuRules rules, List<Analysed> moves, List<Position> positions, List<Candidate> facts) {
        List<Integer> digits = new ArrayList<>();
        for (int i = 0; i < moves.size(); i++) {
            Analysed m = moves.get(i);
            if (m.correct() && m.placedBy() != null) digits.add(i);
        }
        if (digits.isEmpty()) return List.of();
        long[] thinks = digits.stream().mapToLong(i -> moves.get(i).thinkMs()).sorted().toArray();
        long threshold = Math.max(TIP_MIN_MS, TIP_FACTOR * thinks[thinks.length / 2]);
        List<Integer> longest = digits.stream()
                .filter(i -> moves.get(i).thinkMs() >= threshold)
                .sorted(Comparator.comparingLong((Integer i) -> moves.get(i).thinkMs()).reversed())
                .toList();

        int size = rules.getSize();
        List<Tip> tips = new ArrayList<>();
        Set<Move> given = new HashSet<>();
        for (int i : longest) {
            if (tips.size() == MAX_TIPS) break;
            Position at = positions.get(i);
            SolverSearchState before = state(rules, at.board(), facts, at.facts());
            Optional<NextMove> easiest = HumanPidokuSolver.nextMove(before);
            // The same move twice (two long thinks with nothing found between) is one tip.
            if (easiest.isEmpty() || !given.add(easiest.get().move())) continue;
            NextMove next = easiest.get();
            Analysed move = moves.get(i);
            Placement p = move.placement();
            boolean sameCell = next.move().isPlacement() && next.move().getValue() == p.digit()
                    && next.move().getPosition().getRow() * size + next.move().getPosition().getCol() == p.cell();
            boolean easier = !sameCell && move.technique() != null && HARDER.compare(next.strategy(), move.technique()) < 0;
            int[] notes = SolveWalkthrough.notesOf(before);
            boolean needsNotes = !next.move().isPlacement() || !Arrays.equals(notes, SolveWalkthrough.notesOf(SolverSearchState.from(rules, before.toArray())));
            tips.add(new Tip(i, next.strategy(), next.explain(before), next.options(), needsNotes ? notes : null, sameCell, easier));
        }
        return tips;
    }
}
