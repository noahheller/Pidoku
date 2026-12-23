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
import dev.noahheller.pidokuengine.strategy.Unit;
import dev.noahheller.pidokuengine.utils.ArrayUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.IntPredicate;
import java.util.function.Supplier;

/**
 * A player's solve set against the engine's: for each digit they wrote, what the board needed for
 * it at that moment, what was easiest on the board then, and tips from the positions where they
 * spent longest.
 *
 * <p>The board is the one the player had: their correct digits at the time (a wrong digit still on
 * the board rules nothing out), their notes when the browser sent them, and the eliminations they
 * must already have found. Players make eliminations in their heads, so notes don't show them all;
 * when a digit needed one, the solver's eliminations on the way to it are credited to the player
 * and carried on to later digits. Only those the digit depended on are credited: the solver also
 * makes eliminations on its way that have nothing to do with the cell, and those wait for a digit
 * that needs them. That way a naked pair that opens up three cells counts once, as it does for the
 * solver, and the three digits after it are the singles they are.
 *
 * <ul>
 *     <li>A correct digit a single places straight away is that single ({@code direct}).</li>
 *     <li>Otherwise the solver works on from that board until it fills the cell. The digit is
 *     labelled with the hardest technique it took on the way, the single that filled the cell is
 *     {@code placedBy}, and the eliminations it depended on are {@code found}: credited here,
 *     carried on.</li>
 *     <li>A wrong digit is labelled with the move the board needed then.</li>
 * </ul>
 *
 * <p>So a player's technique counts ({@code placedBy} and {@code found} over their correct digits)
 * mean what the solver's step counts mean: one per digit placed, one per elimination.
 *
 * <p>The notes also say which of those eliminations the player had made ({@link NotesCheck}), and
 * the digits on the board whether a wrong one was a slip or a guess ({@link Mistake}, which needs no
 * notes). Both have a third answer, for when there's nothing to tell by.
 *
 * <p>Most digits are singles, found from one look at the board. The rest run the solver, which is
 * bounded by {@code budget}: past it, a digit's technique is left unknown (null).
 *
 * @param moves        the player's digits and erases, in order
 * @param withinBudget every digit was analysed before the budget ran out
 * @param tips         a way on from where the player was stuck longest, longest first (see {@link Tip})
 * @param stuck        where the player got stuck, longest first (see {@link Stuck})
 * @param notesPasses  where the player filled in notes across the board (see {@link NotesPass})
 * @param stuckAtMs    a find this slow, a digit, counts as being stuck (see {@link Stuck})
 */
public record SolveComparison(List<Analysed> moves, boolean withinBudget, List<Tip> tips, List<Stuck> stuck, List<NotesPass> notesPasses,
                              long stuckAtMs) {

    /**
     * A stretch with no digits in which the player put notes into at least half the empty cells
     * (and {@link #NOTES_PASS_MIN_CELLS}): filling in the board's candidates, a way of working (often
     * before a hard puzzle), not being stuck. Its time, from the first note to the last, is left
     * out of the think before {@code move} when judging whether the player was stuck. Found only in
     * notes the browser sends, or earlier in them (see {@link NotesSpan}).
     */
    public record NotesPass(int move, long from, long to) {

        public long ms() {
            return to - from;
        }
    }

    /**
     * A notes pass found earlier, when the notes were at hand (see {@link NotesPass}): what's kept of
     * them for a solve whose notes aren't.
     *
     * @param from the game clock (ms) at its first note
     * @param to   and at its last
     */
    public record NotesSpan(long from, long to) {
    }

    /** How the player got going again after being stuck. */
    public enum Unstuck {
        /** They found the way on themselves. */
        FOUND,
        /** A hint did it. */
        HINT,
        /** They guessed: a wrong digit the board still allowed. */
        GUESS
    }

    /**
     * A place the player got stuck. Their own digits written within {@link #BURST_MS} of each other
     * are one find, and the think before a find is shared among its digits: a find counts as stuck
     * when that's at least {@link #TIP_FACTOR} times their usual and {@link #TIP_MIN_MS}. Also every
     * digit after a hint, and a think as long that ended in a wrong digit the board still allowed (a
     * guess or a misread). A notes pass isn't thinking, so its time is left out, and a moment the
     * player said they weren't stuck at isn't one.
     *
     * @param move        index into {@code moves}: the first digit of the find, or the wrong digit
     * @param thinkMs     the think before it, less any notes pass
     * @param wayOn       the easiest move on the board then, going by the player's digits and the
     *                    eliminations credited so far (not their notes); null if none makes progress
     * @param elimination no single was open then: the singles had run out and the board needed an elimination
     * @param digits      the digits found together (1 but for a find of several)
     */
    public record Stuck(int move, long thinkMs, Unstuck unstuck, StrategyEnum wayOn, boolean elimination, int digits) {
    }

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
     * The player's notes in one cell from {@code t} on, as their browser recorded them.
     *
     * @param mask the candidates noted, bit {@code 1 << digit}; 0 for none
     */
    public record NoteEdit(long t, int cell, int mask) {
    }

    /**
     * What the board offered just before one of the player's moves, on the board as they had it.
     *
     * @param easiest the easiest move's technique (the move the solver would make next); null when
     *                no technique makes progress
     * @param cell    the cell the easiest move fills (row-major), or -1 for an elimination
     * @param digit   its digit, or 0 for an elimination
     * @param options how many cells a single could fill (0: the easiest move is an elimination)
     */
    public record Context(StrategyEnum easiest, int cell, int digit, int options) {
    }

    /**
     * A placement and what the board needed for it.
     *
     * @param technique for a correct digit, the technique that placed it, or the hardest the solver
     *                  needed to reach it; for a wrong one, the move the board needed; null for an
     *                  erase, a digit written again, or once the budget ran out
     * @param direct    a correct digit a single placed straight away, on the board the player had
     *                  (with their notes: then it can also have needed eliminations, which their
     *                  notes showed)
     * @param thinkMs   time since the previous placement or {@link Placement#RESUMED} marker (or since the start, for the first)
     * @param placedBy  for a correct digit new to the board, the single that filled its cell; null otherwise
     * @param found     the eliminations credited to this digit, one technique per elimination, in order
     * @param removed   for each of {@code found}, the candidates it removed: what a player's notes
     *                  would leave out if they had made it (a lucky guess doesn't)
     * @param hintSteps for a correct digit new to the board, the hint steps taken since the last
     *                  such digit: a hint stays up until it's used, so they go to the next digit
     *                  that's right (0 for anything else). A digit after a hint isn't all the player's
     * @param before    for a digit (right or wrong), what the board offered just before it; null for
     *                  an erase, a digit written again, or past the budget
     * @param cheapest  a direct digit no costlier than the cheapest single open: the easiest move there was
     * @param check     what the player's notes back up of a correct digit; {@link NotesCheck#NOTHING} for anything else
     * @param mistake   why a wrong digit was wrong; null for anything else
     */
    public record Analysed(Placement placement, boolean correct, StrategyEnum technique, boolean direct, long thinkMs,
                           StrategyEnum placedBy, List<StrategyEnum> found, List<List<Candidate>> removed, int hintSteps,
                           Context before, boolean cheapest, NotesCheck check, Mistake mistake) {

        public Analysed {
            found = List.copyOf(found);
            removed = removed.stream().map(List::copyOf).toList();
            if (found.size() != removed.size()) throw new IllegalArgumentException("one list of candidates per elimination");
        }

        /** Before the notes and the wrong digits are judged (see {@link SolveComparison#judged}). */
        Analysed(Placement placement, boolean correct, StrategyEnum technique, boolean direct, long thinkMs, StrategyEnum placedBy,
                 List<StrategyEnum> found, List<List<Candidate>> removed, int hintSteps, Context before, boolean cheapest) {
            this(placement, correct, technique, direct, thinkMs, placedBy, found, removed, hintSteps, before, cheapest, NotesCheck.NOTHING, null);
        }

        private Analysed with(NotesCheck check, Mistake mistake) {
            return new Analysed(placement, correct, technique, direct, thinkMs, placedBy, found, removed, hintSteps, before, cheapest, check, mistake);
        }

        /** Nothing judged: an erase, a digit written again, or one past the budget. */
        static Analysed unjudged(Placement p, boolean correct, boolean direct, long thinkMs, int hintSteps) {
            return new Analysed(p, correct, null, direct, thinkMs, null, List.of(), List.of(), hintSteps, null, false);
        }
    }

    /**
     * What the player's notes back up of the eliminations credited to them. A digit and a lucky guess
     * look the same, so an elimination is the player's only once their notes leave out what it
     * removed; until then it's carried on and checked again at each later digit. An elimination a
     * hint led to is the hint's, not the player's to be checked.
     *
     * @param credited the eliminations their notes showed by this digit and hadn't at the one before
     * @param unshown  the digit's {@code technique}, an elimination, when their notes still held
     *                 something it rules out: they guessed, or worked it out in their head. Null
     *                 otherwise, and when there's no telling: no notes sent, or none in those cells
     * @param tried    for a digit whose {@code technique} is an elimination their notes don't show (or
     *                 can't tell about), the wrong digit they wrote in the cell last before it, when
     *                 the board still allowed it: a guess, then. 0 otherwise. Needs no notes
     */
    public record NotesCheck(List<StrategyEnum> credited, StrategyEnum unshown, int tried) {

        static final NotesCheck NOTHING = new NotesCheck(List.of(), null, 0);

        public NotesCheck {
            credited = List.copyOf(credited);
        }
    }

    /** What the board says of a wrong digit. */
    public enum Why {
        /** A row, column or box already held every copy of the digit. */
        SLIP,
        /** The digits on the board still allowed it: a guess, or a misread. */
        GUESS,
        /** No telling: digits that aren't in the log (from another device) may have ruled it out. */
        UNKNOWN
    }

    /**
     * Why a wrong digit was wrong, going by every digit on the board then, wrong ones too.
     *
     * @param clash        for a slip, the first of the cell's row, column and box that already held
     *                     every copy of the digit; null otherwise
     * @param againstNotes for a guess, the player's own notes in the cell had ruled the digit out
     *                     (false when there are none to tell by)
     */
    public record Mistake(Why why, Unit clash, boolean againstNotes) {
    }

    /**
     * Where the player spent longest, and what they could have looked for: the easiest move the
     * board offered just before {@code move}, on the board as they had it (their digits, their
     * notes and the eliminations credited so far). For a digit after a hint, the notes are those
     * from before the hint, so what it showed is still there to find; a wrong digit isn't on its
     * own board yet.
     *
     * @param move        index into {@code moves} of the digit the long think came before: the
     *                    player's own, the one a hint led to, or a wrong one
     * @param strategy    the easiest move's technique
     * @param explanation it, as a player can follow it
     * @param options     how many singles were open then (0 when the move is an elimination)
     * @param notes       the candidates then (row-major, bit {@code 1 << digit}) when the move needs
     *                    them: an elimination, or eliminations already credited; else null
     * @param sameCell    the move fills the cell the player went on to fill (with its digit), so
     *                    never for a wrong digit, though the move can be in its cell
     * @param easier      the move is easier than what the player's digit needed (never for a wrong
     *                    digit: nothing gets there)
     * @param then        the solver's moves after this one, each on the board with those before it
     *                    made, up to and including the first that places a digit (at most
     *                    {@link #MAX_TIP_MOVES} in all; each with {@code then} empty). Only for
     *                    frontends from before 2026-12-23, which moved the tip on along these
     *                    themselves past what the notes showed; it's done here now ({@code skipped})
     * @param board       the digits on the board then (row-major), to try the move on
     * @param answers     every move that counts as finding it there: any single, for a digit; for an
     *                    elimination, every one its technique makes
     * @param skipped     how many of the solver's eliminations came before this move but were already
     *                    in the player's notes, so the tip moved on past them (0: it's the easiest move)
     */
    public record Tip(int move, StrategyEnum strategy, Explanation explanation, int options, int[] notes,
                      boolean sameCell, boolean easier, List<Tip> then, int[] board, List<Move> answers, int skipped) {

        public Tip {
            then = List.copyOf(then);
            answers = List.copyOf(answers);
        }
    }

    /** Most steps the solver takes looking for one cell: enough to fill any board. */
    private static final int MAX_STEPS_PER_CELL = 400;
    /** Tips given, at most. */
    static final int MAX_TIPS = 3;
    /** A think gets a tip only when it's this many times the player's usual (median) think... */
    static final int TIP_FACTOR = 2;
    /** ...and at least this long. */
    static final long TIP_MIN_MS = 30_000;
    /** A tip's moves at most: its own and {@code then}, enough to get past a run of eliminations to a digit. */
    static final int MAX_TIP_MOVES = 8;
    /** The player's own digits written within this of the one before were found together: about the time it takes to write a digit already found, so a run of quick finds (a cascade once the hard part is past) stays apart. */
    static final long BURST_MS = 1_500;
    /** A notes pass puts notes into at least this many cells (and half the empty ones). */
    static final int NOTES_PASS_MIN_CELLS = 4;

    private static final Comparator<StrategyEnum> HARDER =
            Comparator.comparing(StrategyEnum::getTier).thenComparingDouble(StrategyEnum::getCost);

    /** The board just before a move: the correct digits, how many credited eliminations applied, the player's notes (from before the hint, for a digit after one), and every digit written. */
    private record Position(int[][] board, int facts, int[] notes, Written written) {
    }

    /**
     * Every digit on the board just before a move, wrong ones too, as far as the log tells. Past a
     * {@link Placement#RESUMED} marker it may not tell: digits can have gone in (or wrong ones been
     * put right) on another device, and only what's been written here since is certain.
     *
     * @param sure  the digits certain to be there (row-major)
     * @param maybe the digits that may be, bit {@code 1 << digit}: the same ones when there's no doubt
     */
    private record Written(int[] sure, int[] maybe) {

        /** Before {@code placements.get(k)}, with {@code log} what the placements before it leave in each cell. */
        static Written before(int[] log, int[] solution, List<Placement> placements, int k) {
            int[] sure = log.clone();
            int[] maybe = Arrays.stream(log).map(digit -> 1 << digit).toArray();
            int marker = k - 1;
            while (marker >= 0 && !placements.get(marker).isResumed()) marker--;
            if (marker < 0) return new Written(sure, maybe);
            boolean[] since = new boolean[log.length];
            for (Placement p : placements.subList(marker + 1, k)) since[p.cell()] = true;
            // The next thing the log has in each cell (-1 for nothing): a digit shows the right one
            // wasn't there yet, as that can't be written over; an erase shows some digit was.
            int[] next = new int[log.length];
            Arrays.fill(next, -1);
            for (Placement p : placements.subList(k, placements.size()).reversed()) if (!p.isResumed()) next[p.cell()] = p.digit();
            for (int cell = 0; cell < log.length; cell++) {
                if (since[cell] || log[cell] == solution[cell]) continue;
                sure[cell] = PidokuRules.EMPTY;
                if (next[cell] < 0) maybe[cell] |= 1 << solution[cell];
                else if (next[cell] == PidokuRules.EMPTY) maybe[cell] = -1;
            }
            return new Written(sure, maybe);
        }

        /** The first of the cell's row, column and box certain to hold every copy of {@code digit} already: writing it is a slip. Null if none is. */
        Unit clash(PidokuRules rules, int cell, int digit) {
            return fullUnit(rules, cell, digit, other -> sure[other] == digit);
        }

        /** Nothing that may be on the board rules {@code digit} out of the cell. */
        boolean allows(PidokuRules rules, int cell, int digit) {
            return fullUnit(rules, cell, digit, other -> (maybe[other] & (1 << digit)) != 0) == null;
        }

        /** The first of the cell's units where as many other cells as the digit has copies hold it. */
        private static Unit fullUnit(PidokuRules rules, int cell, int digit, IntPredicate holds) {
            int size = rules.getSize();
            for (Unit unit : Unit.unitsOf(new BoardPosition(cell / size, cell % size), rules)) {
                int held = 0;
                for (int i = 0; i < size; i++) {
                    int other = unit.rowOf(i, rules) * size + unit.colOf(i, rules);
                    if (other != cell && holds.test(other)) held++;
                }
                if (held >= rules.getDigitFrequency(digit)) return unit;
            }
            return null;
        }
    }

    /** {@link #of(PidokuRules, int[][], int[][], List, List, List, List, Duration)} for a solve with no hint steps and no notes sent. */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, Duration budget) {
        return of(rules, givens, solution, placements, List.of(), List.of(), List.of(), budget);
    }

    /** {@link #of(PidokuRules, int[][], int[][], List, List, List, List, Duration)} without the player's notes. */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, List<Long> hints,
                                     Duration budget) {
        return of(rules, givens, solution, placements, hints, List.of(), List.of(), budget);
    }

    /** {@link #of(PidokuRules, int[][], int[][], List, List, List, List, Duration)} with nothing the player said they weren't stuck at. */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, List<Long> hints,
                                     List<NoteEdit> notes, Duration budget) {
        return of(rules, givens, solution, placements, hints, notes, List.of(), budget);
    }

    /** {@link #of(PidokuRules, int[][], int[][], List, List, List, List, List, Duration)} with no notes passes known from earlier. */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, List<Long> hints,
                                     List<NoteEdit> notes, List<Long> notStuck, Duration budget) {
        return of(rules, givens, solution, placements, hints, notes, List.of(), notStuck, budget);
    }

    /**
     * @param givens     the puzzle
     * @param solution   its solution
     * @param placements what the player did, in order (validated by the caller); {@link Placement#RESUMED}
     *                   markers only reset the think clock and aren't in {@code moves}
     * @param hints      when the player took hint steps, on the same clock (one time per step)
     * @param notes      the player's notes as they changed, in order; empty when there are none to go
     *                   by (a log from the account, or one whose notes stopped being recorded). A
     *                   note that leaves out a cell's digit is a mistake of theirs and is ignored
     * @param known      notes passes found earlier, in order, for a solve whose notes aren't at hand;
     *                   ignored when {@code notes} has any, which show them better
     * @param notStuck   the times of moves the player said they weren't stuck before (their word wins)
     * @param budget     time allowed for the solver runs, all together
     */
    public static SolveComparison of(PidokuRules rules, int[][] givens, int[][] solution, List<Placement> placements, List<Long> hints,
                                     List<NoteEdit> notes, List<NotesSpan> known, List<Long> notStuck, Duration budget) {
        int size = rules.getSize();
        long[] hintTimes = hints.stream().mapToLong(Long::longValue).sorted().toArray();
        int nextHint = 0;
        List<NoteEdit> edits = notes.stream().sorted(Comparator.comparingLong(NoteEdit::t)).toList();
        int nextEdit = 0;
        int[] noted = notes.isEmpty() ? null : new int[size * size];
        // The notes as they were at the first hint step no digit has used yet, once they've changed since.
        int[] notedAtHint = null;
        long deadline = System.nanoTime() + budget.toNanos();
        // The player's correct digits so far, and the eliminations credited to them (always true:
        // the strategies only rule out digits that aren't the solution's).
        int[][] board = ArrayUtils.copy(givens);
        List<Candidate> facts = new ArrayList<>();
        List<Analysed> moves = new ArrayList<>(placements.size());
        List<Position> positions = new ArrayList<>(placements.size());
        List<NotesPass> notesPasses = new ArrayList<>();
        // Every digit written, wrong ones too: what a slip clashes with.
        int[] written = flat(givens);
        int[] solved = flat(solution);
        boolean withinBudget = true;
        long previous = 0;
        for (int k = 0; k < placements.size(); k++) {
            Placement p = placements.get(k);
            if (p.isResumed()) {
                previous = Math.max(previous, p.t());
                continue;
            }
            // The notes as they were just before the move, and whether the player filled them in
            // across the board meanwhile (only notes since the think began count).
            Set<Integer> gained = new HashSet<>();
            long firstNote = -1, lastNote = -1;
            while (noted != null && nextEdit < edits.size() && edits.get(nextEdit).t() < p.t()) {
                NoteEdit e = edits.get(nextEdit++);
                if (notedAtHint == null && nextHint < hintTimes.length && e.t() >= hintTimes[nextHint]) notedAtHint = noted.clone();
                if (e.t() >= previous) {
                    if ((e.mask() & ~noted[e.cell()]) != 0 && board[e.cell() / size][e.cell() % size] == PidokuRules.EMPTY) gained.add(e.cell());
                    if (firstNote < 0) firstNote = e.t();
                    lastNote = e.t();
                }
                noted[e.cell()] = e.mask();
            }
            if (!gained.isEmpty() && lastNote > firstNote) {
                long empty = Arrays.stream(board).flatMapToInt(Arrays::stream).filter(v -> v == PidokuRules.EMPTY).count();
                if (gained.size() >= Math.max(NOTES_PASS_MIN_CELLS, (empty + 1) / 2)) notesPasses.add(new NotesPass(moves.size(), firstNote, lastNote));
            }
            if (noted == null) {
                for (NotesSpan span : known) {
                    if (span.from() >= previous && span.to() <= p.t()) notesPasses.add(new NotesPass(moves.size(), span.from(), span.to()));
                }
            }
            int[] notesNow = noted == null ? null : noted.clone();
            int row = p.cell() / size, col = p.cell() % size;
            long thinkMs = Math.max(0, p.t() - previous);
            previous = p.t();
            positions.add(new Position(ArrayUtils.copy(board), facts.size(), notesNow, Written.before(written, solved, placements, k)));
            written[p.cell()] = p.digit();
            if (p.isErase()) {
                // Erasing a correct digit takes it off the board; erasing a wrong one changes nothing judged.
                if (givens[row][col] == PidokuRules.EMPTY) board[row][col] = PidokuRules.EMPTY;
                moves.add(Analysed.unjudged(p, false, false, thinkMs, 0));
                continue;
            }
            boolean correct = solution[row][col] == p.digit();
            if (!correct) {
                Context before = null;
                if (System.nanoTime() < deadline) {
                    SolverSearchState now = state(rules, board, facts, facts.size(), notesNow, solution);
                    before = context(now, singles(now, -1, -1, PidokuRules.EMPTY));
                }
                moves.add(new Analysed(p, false, before == null ? null : before.easiest(), false, thinkMs, null, List.of(), List.of(), 0,
                        before, false));
                // Written over a correct digit, it takes that digit off the board, as an erase does.
                if (givens[row][col] == PidokuRules.EMPTY) board[row][col] = PidokuRules.EMPTY;
                continue;
            }
            if (board[row][col] == p.digit()) {
                // Written again (after an undo, say): nothing new to judge.
                moves.add(Analysed.unjudged(p, true, true, thinkMs, 0));
                continue;
            }
            // The hint steps taken since the last correct new digit go to this one.
            int hinted = 0;
            while (nextHint < hintTimes.length && hintTimes[nextHint] <= p.t()) {
                hinted++;
                nextHint++;
            }
            int[][] at = ArrayUtils.copy(board);
            int factCount = facts.size();
            if (hinted > 0 && notedAtHint != null) {
                // What a hint showed may be in the notes by now: the board to try is from before it.
                positions.set(positions.size() - 1, new Position(at, factCount, notedAtHint, positions.getLast().written()));
                notedAtHint = null;
            }
            // What the digit needed is worked out on the digits and the credited eliminations, so
            // an elimination the player's notes show is still credited (judged() checks it
            // against them). Whether it was straight off the board goes by the board they had.
            Supplier<SolverSearchState> fresh = () -> state(rules, at, facts, factCount, null, solution);
            SolverSearchState plain = fresh.get();
            Singles onPlain = singles(plain, row, col, p.digit());
            SolverSearchState theirs = notesNow == null ? plain : state(rules, at, facts, factCount, notesNow, solution);
            Singles open = notesNow == null ? onPlain : singles(theirs, row, col, p.digit());
            Context before = context(theirs, open);
            boolean direct = open.own() != null;
            boolean cheapest = direct && open.ownCost() <= open.minCost() + 1e-9;
            if (onPlain.own() != null) {
                moves.add(new Analysed(p, true, onPlain.own(), true, thinkMs, onPlain.own(), List.of(), List.of(), hinted, before, cheapest));
            } else if (System.nanoTime() < deadline) {
                Route route = routeTo(fresh, row, col, deadline);
                if (route == null) {
                    // Stuck, or the budget ran out on the way.
                    if (System.nanoTime() >= deadline) withinBudget = false;
                    moves.add(new Analysed(p, true, direct ? open.own() : null, direct, thinkMs, direct ? open.own() : null, List.of(),
                            List.of(), hinted, before, cheapest));
                } else {
                    facts.addAll(route.eliminated());
                    moves.add(new Analysed(p, true, route.hardest(), direct, thinkMs, route.placedBy(), route.found(), route.removed(),
                            hinted, before, cheapest));
                }
            } else {
                withinBudget = false;
                moves.add(Analysed.unjudged(p, true, false, thinkMs, hinted));
            }
            board[row][col] = p.digit();
        }
        moves = judged(rules, moves, positions);
        long[] thinks = new long[moves.size()];
        for (int i = 0; i < thinks.length; i++) thinks[i] = moves.get(i).thinkMs();
        for (NotesPass pass : notesPasses) thinks[pass.move()] = Math.max(0, thinks[pass.move()] - pass.ms());
        long[] usual = new long[1];
        List<Stuck> stuck = stuck(rules, solution, moves, thinks, positions, facts, Set.copyOf(notStuck), usual);
        List<Integer> longest = stuck.stream().map(Stuck::move).toList();
        return new SolveComparison(moves, withinBudget, tips(rules, solution, moves, longest, positions, facts), stuck, List.copyOf(notesPasses), usual[0]);
    }

    /** A correct digit new to the board that the player found on their own: no hint, not written again. */
    private static boolean ownDigit(Analysed m) {
        boolean rewrite = m.technique() == null && m.direct();
        return m.correct() && !m.placement().isErase() && !rewrite && m.hintSteps() == 0;
    }

    /**
     * Where the player got stuck, longest first (see {@link Stuck}).
     *
     * @param thinks    each move's think, less any notes pass before it
     * @param notStuck  the times of moves the player said they weren't stuck before
     * @param threshold set to the time a digit that counts as stuck
     */
    private static List<Stuck> stuck(PidokuRules rules, int[][] solution, List<Analysed> moves, long[] thinks,
                                     List<Position> positions, List<Candidate> facts, Set<Long> notStuck, long[] threshold) {
        // The player's own digits in finds: one written within BURST_MS of the one before (also their own) was found with it.
        List<int[]> finds = new ArrayList<>();
        int[] find = null;
        for (int i = 0; i < moves.size(); i++) {
            if (!ownDigit(moves.get(i))) {
                find = null;
                continue;
            }
            if (find != null && find[0] + find[1] == i && thinks[i] < BURST_MS) find[1]++;
            else finds.add(find = new int[]{i, 1});
        }
        long[] paces = finds.stream().mapToLong(f -> thinks[f[0]] / f[1]).sorted().toArray();
        threshold[0] = Math.max(TIP_MIN_MS, paces.length == 0 ? 0 : TIP_FACTOR * paces[paces.length / 2]);

        List<Stuck> stuck = new ArrayList<>();
        Map<Integer, Integer> findAt = new HashMap<>();
        for (int[] f : finds) if (thinks[f[0]] / f[1] >= threshold[0]) findAt.put(f[0], f[1]);
        for (int i = 0; i < moves.size(); i++) {
            Analysed m = moves.get(i);
            Placement p = m.placement();
            Unstuck unstuck = null;
            int digits = 1;
            if (m.correct() && !p.isErase() && m.hintSteps() > 0) unstuck = Unstuck.HINT;
            else if (findAt.containsKey(i)) {
                unstuck = Unstuck.FOUND;
                digits = findAt.get(i);
            } else if (m.mistake() != null && m.mistake().why() == Why.GUESS && thinks[i] >= threshold[0]) {
                unstuck = Unstuck.GUESS;
            }
            if (unstuck != null && !notStuck.contains(p.t())) {
                Position at = positions.get(i);
                SolverSearchState plain = state(rules, at.board(), facts, at.facts(), null, solution);
                Context then = context(plain, singles(plain, -1, -1, PidokuRules.EMPTY));
                stuck.add(new Stuck(i, thinks[i], unstuck, then.easiest(), then.options() == 0, digits));
            }
        }
        stuck.sort(Comparator.comparingLong(Stuck::thinkMs).reversed().thenComparingInt(Stuck::move));
        return List.copyOf(stuck);
    }

    /** An elimination the player's notes haven't shown yet. */
    private record Uncredited(StrategyEnum strategy, List<Candidate> removed) {
    }

    /** The moves with each correct digit's {@link NotesCheck} and each wrong one's {@link Mistake}: no solver runs, so past the budget too. */
    private static List<Analysed> judged(PidokuRules rules, List<Analysed> moves, List<Position> positions) {
        List<Analysed> judged = new ArrayList<>(moves.size());
        List<Uncredited> pending = List.of();
        // The last digit written in each cell.
        Map<Integer, Analysed> last = new HashMap<>();
        for (int i = 0; i < moves.size(); i++) {
            Analysed m = moves.get(i);
            Position at = positions.get(i);
            Placement p = m.placement();
            if (p.isErase()) {
                judged.add(m);
                continue;
            }
            if (!m.correct()) {
                m = m.with(m.check(), mistake(rules, at, p));
            } else {
                List<Uncredited> own = new ArrayList<>();
                if (m.hintSteps() == 0) for (int k = 0; k < m.found().size(); k++) own.add(new Uncredited(m.found().get(k), m.removed().get(k)));
                List<StrategyEnum> credited = new ArrayList<>();
                List<Uncredited> still = new ArrayList<>();
                for (Uncredited e : pending) {
                    if (shown(rules, at.written(), at.notes(), e.removed()) == Shown.YES) credited.add(e.strategy());
                    else still.add(e);
                }
                // Whether the digit's hardest is one of its own eliminations their notes don't show, or contradict.
                boolean uncredited = false, contradicted = false;
                for (Uncredited e : own) {
                    Shown shown = shown(rules, at.written(), at.notes(), e.removed());
                    if (shown == Shown.YES) {
                        credited.add(e.strategy());
                        continue;
                    }
                    still.add(e);
                    if (e.strategy() != m.technique()) continue;
                    uncredited = true;
                    if (shown == Shown.NO) contradicted = true;
                }
                pending = still;
                Analysed before = last.get(p.cell());
                boolean guessed = uncredited && before != null && before.mistake() != null && before.mistake().why() == Why.GUESS;
                m = m.with(new NotesCheck(credited, contradicted ? m.technique() : null, guessed ? before.placement().digit() : 0), null);
            }
            last.put(p.cell(), m);
            judged.add(m);
        }
        return judged;
    }

    private static Mistake mistake(PidokuRules rules, Position at, Placement p) {
        Unit clash = at.written().clash(rules, p.cell(), p.digit());
        if (clash != null) return new Mistake(Why.SLIP, clash, false);
        if (!at.written().allows(rules, p.cell(), p.digit())) return new Mistake(Why.UNKNOWN, null, false);
        // Notes under a digit already in the cell are out of sight.
        int noted = at.notes() == null || at.written().sure()[p.cell()] != PidokuRules.EMPTY ? 0 : at.notes()[p.cell()];
        return new Mistake(Why.GUESS, null, noted != 0 && (noted & (1 << p.digit())) == 0);
    }

    /** Whether the player's notes show an elimination, still hold something it removes, or can't tell. */
    private enum Shown {
        YES, NO, UNKNOWN
    }

    /**
     * Whether the player's notes show an elimination: in each cell it clears that they had notes in,
     * the digit is left out though the digits on the board still allow it. No notes (null, or none in
     * those cells) is no telling, never a no.
     */
    private static Shown shown(PidokuRules rules, Written written, int[] notes, List<Candidate> removed) {
        if (notes == null) return Shown.UNKNOWN;
        int seen = 0;
        for (Candidate c : removed) {
            int cell = c.position().getRow() * rules.getSize() + c.position().getCol();
            if (written.sure()[cell] != PidokuRules.EMPTY || notes[cell] == 0) continue;
            // Ruled out by a digit since: the notes would leave it out anyway.
            if (!written.allows(rules, cell, c.value())) continue;
            if ((notes[cell] & (1 << c.value())) != 0) return Shown.NO;
            seen++;
        }
        return seen > 0 ? Shown.YES : Shown.UNKNOWN;
    }

    /**
     * The board as the player had it: their digits, less the first {@code count} credited
     * eliminations, and less what their notes leave out (when there are notes, and only in cells
     * whose notes still have the cell's digit: leaving that out is a slip of theirs, not a deduction).
     */
    private static SolverSearchState state(PidokuRules rules, int[][] board, List<Candidate> facts, int count, int[] notes, int[][] solution) {
        SolverSearchState state = SolverSearchState.from(rules, board);
        for (int i = 0; i < count; i++) {
            Candidate c = facts.get(i);
            state.eliminate(c.position().getRow(), c.position().getCol(), c.value());
        }
        if (notes != null) {
            int size = rules.getSize();
            for (int cell = 0; cell < notes.length; cell++) {
                int row = cell / size, col = cell % size;
                if (notes[cell] == 0 || board[row][col] != PidokuRules.EMPTY || (notes[cell] & (1 << solution[row][col])) == 0) continue;
                int left = state.candidateMask(row, col) & ~notes[cell];
                for (int d = 1; d < 32; d++) if ((left & (1 << d)) != 0) state.eliminate(row, col, d);
            }
        }
        return state;
    }

    /**
     * The singles open on a board: the cheapest, how many cells they could fill, and the cheapest
     * that puts {@code digit} in the cell ({@code own}, null if none does).
     */
    private record Singles(StrategyEnum cheapest, Move cheapestMove, double minCost, int options, StrategyEnum own, double ownCost) {
    }

    private static Singles singles(SolverSearchState state, int row, int col, int digit) {
        PidokuRules rules = state.getRules();
        StrategyEnum cheapest = null, own = null;
        Move cheapestMove = null;
        double minCost = Double.MAX_VALUE, ownCost = Double.MAX_VALUE;
        Set<BoardPosition> cells = new HashSet<>();
        for (StrategyEnum strategy : StrategyEnum.values()) {
            if (!strategy.placesDigits()) continue;
            for (Move move : strategy.getStrategy().findAll(state)) {
                cells.add(move.getPosition());
                double cost = DifficultyScorer.moveCost(strategy, move, rules);
                if (cost < minCost) {
                    cheapest = strategy;
                    cheapestMove = move;
                    minCost = cost;
                }
                BoardPosition at = move.getPosition();
                if (at.getRow() == row && at.getCol() == col && move.getValue() == digit && cost < ownCost) {
                    own = strategy;
                    ownCost = cost;
                }
            }
        }
        return new Singles(cheapest, cheapestMove, minCost, cells.size(), own, ownCost);
    }

    /** What the board offers: its cheapest single, or with none, the solver's next elimination. */
    private static Context context(SolverSearchState state, Singles open) {
        int size = state.getRules().getSize();
        if (open.cheapest() != null) {
            BoardPosition at = open.cheapestMove().getPosition();
            return new Context(open.cheapest(), at.getRow() * size + at.getCol(), open.cheapestMove().getValue(), open.options());
        }
        return new Context(HumanPidokuSolver.nextMove(state).map(NextMove::strategy).orElse(null), -1, PidokuRules.EMPTY, 0);
    }

    /**
     * The solver's way to a cell: the hardest technique on it, the single that filled the cell, and
     * the eliminations the cell depended on (each one's technique and the candidates it removed, and
     * all of them together).
     */
    private record Route(StrategyEnum hardest, StrategyEnum placedBy, List<StrategyEnum> found, List<List<Candidate>> removed,
                         List<Candidate> eliminated) {
    }

    /**
     * An elimination on the solver's way to a cell, and the cells it reads: its pattern and every
     * cell of the units it reasons about (an intersection removal needs a digit gone from the rest
     * of its box, not just to be in its pattern).
     */
    private record Elimination(StrategyEnum strategy, List<Candidate> removed, Set<BoardPosition> reads) {
    }

    /**
     * Solves on from the board (a fresh copy each time {@code fresh} is called) until the cell is
     * filled, then keeps only the eliminations the cell depended on. Null if the solver gets stuck,
     * runs too long or passes the deadline.
     */
    private static Route routeTo(Supplier<SolverSearchState> fresh, int row, int col, long deadline) {
        SolverSearchState state = fresh.get();
        List<Elimination> made = new ArrayList<>();
        for (int step = 0; step < MAX_STEPS_PER_CELL && state.isEmpty(row, col) && !SearchUtils.isSolved(state); step++) {
            if (System.nanoTime() >= deadline) return null;
            Optional<NextMove> next = HumanPidokuSolver.nextMove(state);
            if (next.isEmpty()) return null;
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
        if (state.isEmpty(row, col)) return null;

        // Which eliminations did the cell need? Leave each out in turn, latest first, and keep it
        // out if singles still reach the cell without it, unless a kept one reads cells it cleared.
        boolean[] keep = new boolean[made.size()];
        Arrays.fill(keep, true);
        for (int i = made.size() - 1; i >= 0 && System.nanoTime() < deadline; i--) {
            if (feedsKept(made, keep, i)) continue;
            keep[i] = false;
            if (singlesTo(fresh, made, keep, row, col) == null) keep[i] = true;
        }
        Reached reached = singlesTo(fresh, made, keep, row, col);
        if (reached == null) return null;
        StrategyEnum hardest = reached.hardest();
        List<StrategyEnum> found = new ArrayList<>();
        List<List<Candidate>> removed = new ArrayList<>();
        List<Candidate> eliminated = new ArrayList<>();
        for (int i = 0; i < made.size(); i++) {
            if (!keep[i]) continue;
            Elimination e = made.get(i);
            if (HARDER.compare(e.strategy(), hardest) > 0) hardest = e.strategy();
            found.add(e.strategy());
            removed.add(e.removed());
            eliminated.addAll(e.removed());
        }
        return new Route(hardest, reached.placedBy(), found, removed, eliminated);
    }

    /** A kept elimination after {@code i} reads a cell that {@code i} cleared: finding it needed {@code i}. */
    private static boolean feedsKept(List<Elimination> made, boolean[] keep, int i) {
        for (int j = i + 1; j < made.size(); j++) {
            if (!keep[j]) continue;
            for (Candidate c : made.get(i).removed()) if (made.get(j).reads().contains(c.position())) return true;
        }
        return false;
    }

    /** Singles reached the cell: the single that filled it, and the hardest single on the way. */
    private record Reached(StrategyEnum placedBy, StrategyEnum hardest) {
    }

    /**
     * Whether singles alone fill the cell on the board with the kept eliminations made: each time,
     * the cell's cheapest single if it has one, else the board's cheapest. Null if they don't.
     */
    private static Reached singlesTo(Supplier<SolverSearchState> fresh, List<Elimination> made, boolean[] keep, int row, int col) {
        SolverSearchState state = fresh.get();
        for (int i = 0; i < made.size(); i++) {
            if (!keep[i]) continue;
            for (Candidate c : made.get(i).removed()) state.eliminate(c.position().getRow(), c.position().getCol(), c.value());
        }
        PidokuRules rules = state.getRules();
        StrategyEnum hardest = null;
        while (state.isEmpty(row, col)) {
            StrategyEnum best = null, forTarget = null;
            Move bestMove = null, targetMove = null;
            double bestCost = Double.MAX_VALUE, targetCost = Double.MAX_VALUE;
            for (StrategyEnum strategy : StrategyEnum.values()) {
                if (!strategy.placesDigits()) continue;
                for (Move move : strategy.getStrategy().findAll(state)) {
                    double cost = DifficultyScorer.moveCost(strategy, move, rules);
                    BoardPosition at = move.getPosition();
                    if (at.getRow() == row && at.getCol() == col && cost < targetCost) {
                        forTarget = strategy;
                        targetMove = move;
                        targetCost = cost;
                    }
                    if (cost < bestCost) {
                        best = strategy;
                        bestMove = move;
                        bestCost = cost;
                    }
                }
            }
            if (forTarget != null) {
                if (hardest == null || HARDER.compare(forTarget, hardest) > 0) hardest = forTarget;
                targetMove.applyTo(state);
                return new Reached(forTarget, hardest);
            }
            if (best == null) return null;
            if (hardest == null || HARDER.compare(best, hardest) > 0) hardest = best;
            bestMove.applyTo(state);
        }
        return null;
    }

    /**
     * The easiest move open where the player was stuck, longest first, whichever way they got going
     * again: at most {@link #MAX_TIPS}.
     *
     * @param longest the moves they were stuck before, longest first
     */
    private static List<Tip> tips(PidokuRules rules, int[][] solution, List<Analysed> moves, List<Integer> longest, List<Position> positions,
                                  List<Candidate> facts) {
        List<Tip> tips = new ArrayList<>();
        Set<Move> given = new HashSet<>();
        for (int i : longest) {
            if (tips.size() == MAX_TIPS) break;
            Position at = positions.get(i);
            SolverSearchState before = state(rules, at.board(), facts, at.facts(), at.notes(), solution);
            Optional<NextMove> easiest = HumanPidokuSolver.nextMove(before);
            // The board already has what their notes leave out, except in a cell whose notes leave
            // out its own digit (see state()). An elimination only those cells need is one they had
            // made too. Never before a digit after a hint: that elimination can be the hint's.
            int skipped = 0;
            while (easiest.isPresent() && !easiest.get().move().isPlacement() && moves.get(i).hintSteps() == 0 && skipped < MAX_TIP_MOVES - 1
                    && shown(rules, at.written(), at.notes(), easiest.get().move().getEliminations()) == Shown.YES) {
                easiest.get().move().applyTo(before);
                easiest = HumanPidokuSolver.nextMove(before);
                skipped++;
            }
            // The same move twice (two long thinks with nothing found between, or a wrong digit and
            // then the right one) is one tip, on the longest.
            if (easiest.isEmpty() || !given.add(easiest.get().move())) continue;
            // The easiest move, then the solver's moves after it up to a digit.
            List<Tip> route = new ArrayList<>();
            Optional<NextMove> next = easiest;
            while (next.isPresent() && route.size() < MAX_TIP_MOVES) {
                route.add(tipAt(rules, i, moves.get(i), next.get(), before));
                if (next.get().move().isPlacement()) break;
                next.get().move().applyTo(before);
                next = HumanPidokuSolver.nextMove(before);
            }
            Tip first = route.getFirst();
            tips.add(new Tip(i, first.strategy(), first.explanation(), first.options(), first.notes(), first.sameCell(), first.easier(),
                    route.subList(1, route.size()), first.board(), first.answers(), skipped));
        }
        return tips;
    }

    /** One move of a tip before the player's digit {@code move} (index {@code i}), on the board as it stands. */
    private static Tip tipAt(PidokuRules rules, int i, Analysed move, NextMove next, SolverSearchState state) {
        int size = rules.getSize();
        Placement p = move.placement();
        boolean sameCell = next.move().isPlacement() && next.move().getValue() == p.digit()
                && next.move().getPosition().getRow() * size + next.move().getPosition().getCol() == p.cell();
        boolean easier = move.correct() && !sameCell && move.technique() != null && HARDER.compare(next.strategy(), move.technique()) < 0;
        int[] notes = SolveWalkthrough.notesOf(state);
        boolean needsNotes = !next.move().isPlacement() || !Arrays.equals(notes, SolveWalkthrough.notesOf(SolverSearchState.from(rules, state.toArray())));
        // Any single finds a digit; an elimination is found by any move its technique makes.
        List<Move> answers = new ArrayList<>();
        for (StrategyEnum strategy : StrategyEnum.values()) {
            if (next.move().isPlacement() ? strategy.placesDigits() : strategy == next.strategy()) answers.addAll(strategy.getStrategy().findAll(state));
        }
        return new Tip(i, next.strategy(), next.explain(state), next.options(), needsNotes ? notes : null, sameCell, easier, List.of(),
                flat(state.toArray()), answers, 0);
    }

    private static int[] flat(int[][] grid) {
        return Arrays.stream(grid).flatMapToInt(Arrays::stream).toArray();
    }
}
