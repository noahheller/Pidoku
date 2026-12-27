package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * What a player's browser sends of their solve, to set against the solver's. Any part may be left out
 * (null), and none is bounded or checked before it gets here: a part that doesn't check out is dropped,
 * as if it weren't sent, never an error.
 *
 * @param placements the solve as the browser recorded it, {@code [t, cell, digit]} each. Without one
 *                   (or with one that doesn't check out), a supporter's kept solve is used
 * @param hints      when they took hint steps
 * @param notes      the player's notes as they changed, {@code [t, cell, mask]} each (mask bit
 *                   {@code 1 << digit}), with the solve sent: an empty list says they took none, and
 *                   leaving it out that it isn't known. Used for this answer only, never kept; what a
 *                   supporter's kept solve keeps of them is when they filled in notes across the board
 * @param notStuck   the times of moves the player says they weren't stuck before (in the solve sent or
 *                   the kept one), added to those said earlier. Kept with a supporter's kept solve, else
 *                   used for this answer only
 * @param takenBack  the times of any they take back. Both are changes rather than the whole list, so a
 *                   device that hasn't seen another's marks can't undo them
 */
public record SolveSubmission(List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                              List<Long> notStuck, List<Long> takenBack) {

    static final SolveSubmission NOTHING = new SolveSubmission(null, null, null, null, null);

    /** The most note changes taken: the browser's log holds no more events than this. */
    static final int MAX_NOTE_EDITS = 4_000;
    /** The most "not stuck" times taken: one per move at most, and a log has no more placements than this. */
    static final int MAX_NOT_STUCK = SolveLog.MAX_PLACEMENTS;

    /** The solve sent, if there is one and it's one the puzzle could have (see {@link SolveLog#parse}). */
    Optional<SolveLog> log(Puzzle puzzle) {
        return SolveLog.parse(placements, hints, puzzle);
    }

    /**
     * The notes sent, if they check out: in time order, cells on the board, candidates among its
     * digits, at most {@link #MAX_NOTE_EDITS}. An empty list is a player who took none. One that
     * doesn't fit drops them all: the comparison then goes by the digits, and when they filled in
     * notes isn't known.
     */
    Optional<List<NoteEdit>> noteEdits(int size) {
        if (notes == null || notes.size() > MAX_NOTE_EDITS) {
            return Optional.empty();
        }
        int allowed = NoteMasks.allDigits(new PidokuRules(size));
        List<NoteEdit> edits = new ArrayList<>(notes.size());
        long last = 0;
        for (List<Long> note : notes) {
            // Not contains(null): immutable lists throw on it.
            if (note == null || note.size() != 3 || note.stream().anyMatch(Objects::isNull)) {
                return Optional.empty();
            }
            long t = note.get(0);
            long cell = note.get(1);
            long mask = note.get(2);
            if (t < last || cell < 0 || cell >= (long) size * size || mask < 0 || (mask & ~allowed) != 0) {
                return Optional.empty();
            }
            last = t;
            edits.add(new NoteEdit(t, (int) cell, (int) mask));
        }
        return Optional.of(edits);
    }

    /** The {@link #notStuck} times that are a digit's in this solve. */
    List<Long> notStuckIn(SolveLog log) {
        return digitTimes(notStuck, log);
    }

    /** The {@link #takenBack} times that are a digit's in this solve. */
    List<Long> takenBackIn(SolveLog log) {
        return digitTimes(takenBack, log);
    }

    /** None if there are too many or one is missing. */
    private static List<Long> digitTimes(List<Long> times, SolveLog log) {
        if (times == null || times.size() > MAX_NOT_STUCK || times.stream().anyMatch(Objects::isNull)) {
            return List.of();
        }
        return log.digitTimes(times);
    }
}
