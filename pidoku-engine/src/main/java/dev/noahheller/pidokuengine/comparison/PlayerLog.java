package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;

import java.util.List;

/**
 * What a player did in one solve, for {@link SolveComparison}: start from {@link #of} and add what
 * else is known. Every time is on the same game clock (ms).
 *
 * @param placements  their digits and erases, in order (validated by the caller); {@link Placement#RESUMED}
 *                    markers only reset the think clock and aren't in {@link SolveComparison#moves}
 * @param hints       when they took hint steps (one time per step)
 * @param notes       their notes as they changed; empty when there are none to go by (a log from the
 *                    account, or one whose notes stopped being recorded). A note that leaves out a
 *                    cell's digit is a mistake of theirs and is ignored
 * @param knownPasses notes passes found earlier, in order, for a solve whose notes aren't at hand;
 *                    ignored when {@code notes} has any, which show them better
 * @param notStuck    the times of moves they said they weren't stuck before (their word wins)
 */
public record PlayerLog(List<Placement> placements, List<Long> hints, List<NoteEdit> notes, List<NotesSpan> knownPasses, List<Long> notStuck) {

    public PlayerLog {
        placements = List.copyOf(placements);
        hints = List.copyOf(hints);
        notes = List.copyOf(notes);
        knownPasses = List.copyOf(knownPasses);
        notStuck = List.copyOf(notStuck);
    }

    /** A log of digits and erases alone. */
    public static PlayerLog of(List<Placement> placements) {
        return new PlayerLog(placements, List.of(), List.of(), List.of(), List.of());
    }

    public PlayerLog withHints(List<Long> hints) {
        return new PlayerLog(placements, hints, notes, knownPasses, notStuck);
    }

    public PlayerLog withNotes(List<NoteEdit> notes) {
        return new PlayerLog(placements, hints, notes, knownPasses, notStuck);
    }

    public PlayerLog withKnownPasses(List<NotesSpan> knownPasses) {
        return new PlayerLog(placements, hints, notes, knownPasses, notStuck);
    }

    public PlayerLog withNotStuck(List<Long> notStuck) {
        return new PlayerLog(placements, hints, notes, knownPasses, notStuck);
    }
}
