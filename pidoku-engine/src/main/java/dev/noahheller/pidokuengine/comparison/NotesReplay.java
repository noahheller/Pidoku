package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesPass;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Plays the player's notes forward move by move, and finds where they filled them in across the board. */
final class NotesReplay {

    private final int size;
    private final List<NoteEdit> edits;
    private final List<NotesSpan> known;
    private final List<NotesPass> passes = new ArrayList<>();
    private int nextEdit = 0;
    /** The notes as they stand (row-major), or null when none were sent. */
    private final int[] noted;
    /** The notes as they were at the first hint step no digit has used yet, once they've changed since. */
    private int[] atHint = null;

    /**
     * @param edits the player's notes as they changed; empty when there are none to go by
     * @param known notes passes found earlier, used only when {@code edits} is empty
     */
    NotesReplay(int size, List<NoteEdit> edits, List<NotesSpan> known) {
        this.size = size;
        this.edits = edits.stream().sorted(Comparator.comparingLong(NoteEdit::t)).toList();
        this.known = known;
        this.noted = edits.isEmpty() ? null : new int[size * size];
    }

    /**
     * Plays the notes made before a move, and adds a notes pass if the player filled them in across
     * the board meanwhile.
     *
     * @param move       the move's index
     * @param thinkStart when the think before the move began: only notes since then make a pass
     * @param t          when the move was made
     * @param hintAt     the time of the first hint step no digit has used yet, or {@link Long#MAX_VALUE}
     * @param board      the player's correct digits before the move
     */
    void playTo(int move, long thinkStart, long t, long hintAt, int[][] board) {
        if (noted == null) {
            for (NotesSpan span : known) {
                if (span.from() >= thinkStart && span.to() <= t) passes.add(new NotesPass(move, span.from(), span.to()));
            }
            return;
        }
        Set<Integer> gained = new HashSet<>();
        long firstNote = -1, lastNote = -1;
        while (nextEdit < edits.size() && edits.get(nextEdit).t() < t) {
            NoteEdit e = edits.get(nextEdit++);
            if (atHint == null && e.t() >= hintAt) atHint = noted.clone();
            if (e.t() >= thinkStart) {
                if ((e.mask() & ~noted[e.cell()]) != 0 && board[e.cell() / size][e.cell() % size] == PidokuRules.EMPTY) gained.add(e.cell());
                if (firstNote < 0) firstNote = e.t();
                lastNote = e.t();
            }
            noted[e.cell()] = e.mask();
        }
        if (!gained.isEmpty() && lastNote > firstNote) {
            long empty = Arrays.stream(board).flatMapToInt(Arrays::stream).filter(v -> v == PidokuRules.EMPTY).count();
            if (gained.size() >= Math.max(SolveComparison.NOTES_PASS_MIN_CELLS, (empty + 1) / 2)) passes.add(new NotesPass(move, firstNote, lastNote));
        }
    }

    /** A copy of the notes as they stand, or null when none were sent. */
    int[] now() {
        return noted == null ? null : noted.clone();
    }

    /**
     * For the digit that uses the hint steps so far: the notes from before them, or null if they
     * haven't changed since. What a hint showed may be in the notes by now.
     */
    int[] takeBeforeHint() {
        int[] before = atHint;
        atHint = null;
        return before;
    }

    List<NotesPass> passes() {
        return List.copyOf(passes);
    }
}
