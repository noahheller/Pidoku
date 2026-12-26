package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.time.Duration;
import java.util.List;
import java.util.Set;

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
 *     <li>A correct digit a single places right away is that single ({@code direct}).</li>
 *     <li>Otherwise the solver works on from that board until it fills the cell. The digit is
 *     labeled with the hardest technique it took on the way, the single that filled the cell is
 *     {@code placedBy}, and the eliminations it depended on are {@code found}: credited here,
 *     carried on.</li>
 *     <li>A wrong digit is labeled with the move the board needed then.</li>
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
 * @param withinBudget every digit was analyzed before the budget ran out
 * @param tips         a way on from where the player was stuck longest, longest first (see {@link Tip})
 * @param stuck        where the player got stuck, longest first (see {@link Stuck})
 * @param notesPasses  where the player filled in notes across the board (see {@link NotesPass})
 * @param stuckAtMs    a find this slow, a digit, counts as being stuck (see {@link Stuck})
 */
public record SolveComparison(List<Analyzed> moves, boolean withinBudget, List<Tip> tips, List<Stuck> stuck, List<NotesPass> notesPasses,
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
     * @param direct    a correct digit a single placed right away, on the board the player had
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
    public record Analyzed(Placement placement, boolean correct, StrategyEnum technique, boolean direct, long thinkMs,
                           StrategyEnum placedBy, List<StrategyEnum> found, List<List<Candidate>> removed, int hintSteps,
                           Context before, boolean cheapest, NotesCheck check, Mistake mistake) {

        public Analyzed {
            found = List.copyOf(found);
            removed = removed.stream().map(List::copyOf).toList();
            if (found.size() != removed.size()) throw new IllegalArgumentException("one list of candidates per elimination");
        }

        /** Before the notes and the wrong digits are judged (see {@link MoveJudge}). */
        Analyzed(Placement placement, boolean correct, StrategyEnum technique, boolean direct, long thinkMs, StrategyEnum placedBy,
                 List<StrategyEnum> found, List<List<Candidate>> removed, int hintSteps, Context before, boolean cheapest) {
            this(placement, correct, technique, direct, thinkMs, placedBy, found, removed, hintSteps, before, cheapest, NotesCheck.NOTHING, null);
        }

        Analyzed with(NotesCheck check, Mistake mistake) {
            return new Analyzed(placement, correct, technique, direct, thinkMs, placedBy, found, removed, hintSteps, before, cheapest, check, mistake);
        }

        /** Nothing judged: an erase, a digit written again, or one past the budget. */
        static Analyzed unjudged(Placement p, boolean correct, boolean direct, long thinkMs, int hintSteps) {
            return new Analyzed(p, correct, null, direct, thinkMs, null, List.of(), List.of(), hintSteps, null, false);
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
        return new SolveAnalyzer(rules, givens, solution, placements, hints, notes, known, budget).compare(Set.copyOf(notStuck));
    }
}
