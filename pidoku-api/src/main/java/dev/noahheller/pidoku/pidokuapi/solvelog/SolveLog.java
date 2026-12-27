package dev.noahheller.pidoku.pidokuapi.solvelog;

import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * A solve as the browser recorded it, digits only: what the player wrote and erased, and when they
 * took hint steps, on the game clock (pauses don't count). The browser keeps the full log, notes
 * and all; this is the part the server analyzes, and keeps for supporters.
 *
 * @param placements in order
 * @param hints      the game-clock times of hint steps, in order
 * @param marks      what's kept of how the player solved it besides the digits; {@link Marks#UNKNOWN}
 *                   for a log just sent
 */
public record SolveLog(List<Placement> placements, List<Long> hints, Marks marks) {

    /**
     * What a kept solve remembers in place of the notes, which are never kept.
     *
     * @param notesPasses when the player filled in notes across the board, in order; null when that
     *                    isn't known (which isn't the same as never)
     * @param notStuck    the times of the moves they said they weren't stuck before
     */
    public record Marks(List<NotesSpan> notesPasses, List<Long> notStuck) {

        public static final Marks UNKNOWN = new Marks(null, List.of());

        public Marks {
            notesPasses = notesPasses == null ? null : List.copyOf(notesPasses);
            notStuck = List.copyOf(notStuck);
        }

        /** Whether it's known when they filled in notes, so a notes pass can't be taken for being stuck. */
        public boolean notesKnown() {
            return notesPasses != null;
        }
    }

    /** Enough for every cell, a messy solve's wrong digits and erases, many times over. */
    public static final int MAX_PLACEMENTS = 400;
    public static final int MAX_HINTS = 300;
    /** A game clock past this isn't a real solve. */
    static final long MAX_TIME_MS = 30L * 24 * 60 * 60 * 1000;

    public SolveLog {
        placements = List.copyOf(placements);
        hints = List.copyOf(hints);
    }

    public SolveLog(List<Placement> placements, List<Long> hints) {
        this(placements, hints, Marks.UNKNOWN);
    }

    public SolveLog withMarks(Marks marks) {
        return new SolveLog(placements, hints, marks);
    }

    /**
     * The log, if it's one the puzzle could have: within the caps, times in order, cells in the
     * board and not givens, Pidoku digits, and every cell it touches after its last
     * {@link Placement#RESUMED} marker left with the solution's digit (before one, a digit from
     * another device or a restart may have replaced it unlogged). Empty otherwise, never an
     * exception: a bad log is dropped, never the solve it came with.
     *
     * @param placements {@code [t, cell, digit]} each, as sent; digit 0 for an erase, and
     *                   {@code [t, -1, 0]} where the clock resumed ({@link Placement#RESUMED})
     * @param hints      hint-step times, as sent; may be null
     */
    public static Optional<SolveLog> parse(List<List<Long>> placements, List<Long> hints, Puzzle puzzle) {
        return parse(placements, hints, puzzle.getSize(), Grids.toCells(puzzle.getGivens()), Grids.toCells(puzzle.getSolution()));
    }

    /** {@link #parse(List, List, Puzzle)} for a puzzle read as columns: its size, givens and solution (flat, row-major). */
    static Optional<SolveLog> parse(List<List<Long>> placements, List<Long> hints, int size, int[] givens, int[] solution) {
        if (placements == null || placements.isEmpty() || placements.size() > MAX_PLACEMENTS) {
            return Optional.empty();
        }
        List<Long> hintTimes = hints == null ? List.of() : hints;
        if (hintTimes.size() > MAX_HINTS || !inOrder(hintTimes)) {
            return Optional.empty();
        }

        PidokuRules rules = new PidokuRules(size);
        Map<Integer, Integer> last = new HashMap<>();
        long previous = 0;
        List<Placement> parsed = new ArrayList<>(placements.size());
        for (List<Long> entry : placements) {
            // Not contains(null): immutable lists throw on it.
            if (entry == null || entry.size() != 3 || entry.stream().anyMatch(Objects::isNull)) {
                return Optional.empty();
            }
            long t = entry.get(0), cell = entry.get(1), digit = entry.get(2);
            if (t < previous || t > MAX_TIME_MS) {
                return Optional.empty();
            }
            if (cell == Placement.RESUMED && digit == PidokuRules.EMPTY) {
                previous = t;
                parsed.add(Placement.resumed(t));
                // What's on the board now came partly from elsewhere (another device, a restart), so a
                // cell last written before this may hold anything: only later writes are checked.
                last.clear();
                continue;
            }
            if (cell < 0 || cell >= (long) size * size || givens[(int) cell] != PidokuRules.EMPTY) {
                return Optional.empty();
            }
            if (digit < 0 || digit > size || (digit != PidokuRules.EMPTY && !rules.isPlayableValue((int) digit))) {
                return Optional.empty();
            }
            previous = t;
            last.put((int) cell, (int) digit);
            parsed.add(new Placement(t, (int) cell, (int) digit));
        }
        for (Map.Entry<Integer, Integer> cell : last.entrySet()) {
            if (cell.getValue() != solution[cell.getKey()]) {
                return Optional.empty();
            }
        }
        return Optional.of(new SolveLog(parsed, hintTimes));
    }

    /** Whether this is the same solve as {@code other}, whatever their marks: the same digits and hint steps at the same times. */
    public boolean sameSolve(SolveLog other) {
        return placements.equals(other.placements) && hints.equals(other.hints);
    }

    /** Those of {@code times} that are when a digit of this solve went in, in order: the only ones a mark can be about. */
    public List<Long> digitTimes(List<Long> times) {
        Set<Long> digits = placements.stream().filter(p -> !p.isResumed() && !p.isErase()).map(Placement::t).collect(Collectors.toSet());
        return times.stream().filter(digits::contains).distinct().sorted().toList();
    }

    private static boolean inOrder(List<Long> times) {
        long previous = 0;
        for (Long t : times) {
            if (t == null || t < previous || t > MAX_TIME_MS) {
                return false;
            }
            previous = t;
        }
        return true;
    }

    /** As sent and stored: {@code [t, cell, digit]} each. */
    public List<List<Long>> placementTriples() {
        return placements.stream().map(p -> List.of(p.t(), (long) p.cell(), (long) p.digit())).toList();
    }
}
