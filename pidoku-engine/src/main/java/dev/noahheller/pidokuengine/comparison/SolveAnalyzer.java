package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Context;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesPass;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.solving.OpenPlacements;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.utils.ArrayUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Makes one {@link SolveComparison}: replays the player's log, working out what the board needed for
 * each digit as it goes, then has the moves judged ({@link MoveJudge}) and the stuck moments and tips
 * found ({@link StuckFinder}, {@link TipFinder}). Used once.
 */
final class SolveAnalyzer {

    private final PidokuRules rules;
    private final int[][] givens;
    private final int[][] solution;
    private final List<Placement> placements;
    /** When the player took hint steps, in order. */
    private final long[] hints;
    private final NotesReplay notes;
    /** When the budget runs out, by {@link System#nanoTime}. */
    private final long deadline;

    /** The player's correct digits so far, with the puzzle's. */
    private final int[][] board;
    /** The eliminations credited to them so far. */
    private final List<Candidate> credited = new ArrayList<>();
    /** The hint steps already gone to a digit. */
    private int hintsUsed = 0;
    private boolean withinBudget = true;

    /** What came of the replay: each move, and the board just before it. */
    private final List<Analyzed> moves;
    private final List<PlayerBoard> boards;

    /** The parameters are those of {@link SolveComparison#of(PidokuRules, int[][], int[][], List, List, List, List, List, Duration)}. */
    SolveAnalyzer(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, List<Long> hints,
                  List<NoteEdit> notes, List<NotesSpan> known, Duration budget) {
        this.rules = rules;
        this.givens = givens;
        this.solution = solution;
        this.placements = placements;
        this.hints = hints.stream().mapToLong(Long::longValue).sorted().toArray();
        this.notes = new NotesReplay(rules.getSize(), notes, known);
        this.deadline = System.nanoTime() + budget.toNanos();
        this.board = ArrayUtils.copy(givens);
        this.moves = new ArrayList<>(placements.size());
        this.boards = new ArrayList<>(placements.size());
    }

    /** @param notStuck the times of moves the player said they weren't stuck before */
    SolveComparison compare(Set<Long> notStuck) {
        replay();
        List<Analyzed> judged = MoveJudge.judge(moves, boards);
        List<NotesPass> notesPasses = notes.passes();
        StuckFinder.Result found = StuckFinder.find(judged, boards, notesPasses, notStuck);
        return new SolveComparison(judged, withinBudget, TipFinder.find(found.stuck(), judged, boards), found.stuck(), notesPasses,
                found.thresholdMs());
    }

    private void replay() {
        int[] solved = ArrayUtils.flatten(solution);
        // Every digit written, wrong ones too: what a slip clashes with.
        int[] written = ArrayUtils.flatten(givens);
        long thinkStart = 0;
        for (int k = 0; k < placements.size(); k++) {
            Placement p = placements.get(k);
            if (p.isResumed()) {
                thinkStart = Math.max(thinkStart, p.t());
                continue;
            }
            notes.playTo(moves.size(), thinkStart, p.t(), hintsUsed < hints.length ? hints[hintsUsed] : Long.MAX_VALUE, board);
            PlayerBoard before = new PlayerBoard(rules, solution, ArrayUtils.copy(board), List.copyOf(credited), notes.now(),
                    WrittenDigits.before(written, solved, placements, k));
            boards.add(before);
            moves.add(analyze(p, before, Math.max(0, p.t() - thinkStart)));
            written[p.cell()] = p.digit();
            thinkStart = p.t();
        }
    }

    /** One move, which is then made on {@link #board}. */
    private Analyzed analyze(Placement p, PlayerBoard before, long thinkMs) {
        BoardPosition cell = BoardPosition.ofIndex(p.cell(), rules.getSize());
        int row = cell.getRow(), col = cell.getCol();
        if (p.isErase()) {
            // Erasing a correct digit takes it off the board; erasing a wrong one changes nothing judged.
            clear(row, col);
            return Analyzed.unjudged(p, false, false, thinkMs, 0);
        }
        if (solution[row][col] != p.digit()) {
            // Written over a correct digit, it takes that digit off the board, as an erase does.
            clear(row, col);
            return wrongDigit(p, before, thinkMs);
        }
        if (board[row][col] == p.digit()) {
            // Written again (after an undo, say): nothing new to judge.
            return Analyzed.unjudged(p, true, true, thinkMs, 0);
        }
        board[row][col] = p.digit();
        return newDigit(p, cell, before, thinkMs);
    }

    private void clear(int row, int col) {
        if (givens[row][col] == PidokuRules.EMPTY) board[row][col] = PidokuRules.EMPTY;
    }

    /** A wrong digit is labeled with the move the board needed then. */
    private Analyzed wrongDigit(Placement p, PlayerBoard before, long thinkMs) {
        Context offered = System.nanoTime() < deadline ? PlayerBoard.offered(before.asNoted()) : null;
        return new Analyzed(p, false, offered == null ? null : offered.easiest(), false, thinkMs, null, List.of(), List.of(), 0,
                offered, false);
    }

    /** A correct digit new to the board: the single that placed it, or what the solver needed to get to it. */
    private Analyzed newDigit(Placement p, BoardPosition cell, PlayerBoard before, long thinkMs) {
        int hinted = useHints(p.t());
        // What the digit needed is worked out on the digits and the credited eliminations, so
        // an elimination the player's notes show is still credited (MoveJudge checks it
        // against them). Whether it was straight off the board goes by the board they had.
        SolverSearchState plain = before.withoutNotes();
        OpenPlacements onPlain = OpenPlacements.on(plain);
        SolverSearchState theirs = before.notes() == null ? plain : before.asNoted();
        OpenPlacements open = before.notes() == null ? onPlain : OpenPlacements.on(theirs);
        Context offered = PlayerBoard.offered(theirs, open);
        // The easiest single that places the digit, on the digits alone and on the board they had.
        Optional<NextMove> plainSingle = onPlain.cheapestFor(cell, p.digit());
        Optional<NextMove> single = open.cheapestFor(cell, p.digit());
        boolean direct = single.isPresent();
        boolean cheapest = direct && single.get().cost() <= open.cheapest().orElseThrow().cost() + 1e-9;

        if (plainSingle.isPresent()) {
            StrategyEnum strategy = plainSingle.get().strategy();
            return new Analyzed(p, true, strategy, true, thinkMs, strategy, List.of(), List.of(), hinted, offered, cheapest);
        }
        if (System.nanoTime() >= deadline) {
            withinBudget = false;
            return Analyzed.unjudged(p, true, false, thinkMs, hinted);
        }
        RouteFinder.Route route = RouteFinder.find(before, cell, deadline);
        if (route == null) {
            // Stuck, or the budget ran out on the way.
            if (System.nanoTime() >= deadline) withinBudget = false;
            StrategyEnum strategy = single.map(NextMove::strategy).orElse(null);
            return new Analyzed(p, true, strategy, direct, thinkMs, strategy, List.of(), List.of(), hinted, offered, cheapest);
        }
        route.removed().forEach(credited::addAll);
        return new Analyzed(p, true, route.hardest(), direct, thinkMs, route.placedBy(), route.found(), route.removed(), hinted, offered,
                cheapest);
    }

    /** How many hint steps were taken since the last correct new digit: they go to this one, written at {@code t}. */
    private int useHints(long t) {
        int hinted = 0;
        while (hintsUsed < hints.length && hints[hintsUsed] <= t) {
            hinted++;
            hintsUsed++;
        }
        if (hinted > 0) {
            // What a hint showed may be in the notes by now: the board to try is from before it.
            int[] beforeHint = notes.takeBeforeHint();
            if (beforeHint != null) boards.set(boards.size() - 1, boards.getLast().withNotes(beforeHint));
        }
        return hinted;
    }
}
