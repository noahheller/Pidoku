package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.LongStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/** What a browser's notes and marks have to look like to be used. The digits' rules are in SolveLogTest. */
class SolveSubmissionTest {

    private static final int SIZE = 9;

    private static SolveSubmission notes(List<List<Long>> notes) {
        return new SolveSubmission(null, null, notes, null, null);
    }

    private static SolveSubmission notStuck(List<Long> times) {
        return new SolveSubmission(null, null, null, times, null);
    }

    @Test
    void notesAreReadAsEdits() {
        assertThat(notes(List.of(List.of(1_000L, 0L, 0b10L), List.of(1_000L, 80L, 0L))).noteEdits(SIZE))
                .hasValue(List.of(new NoteEdit(1_000, 0, 0b10), new NoteEdit(1_000, 80, 0)));
    }

    @Test
    void takingNoNotesIsntTheSameAsNotSayingSo() {
        assertThat(notes(List.of()).noteEdits(SIZE)).hasValue(List.of());
        assertThat(notes(null).noteEdits(SIZE)).isEmpty();
    }

    static Stream<List<Long>> badNotes() {
        return Stream.of(
                List.of(999L, 0L, 0b10L),       // before the one ahead of it
                List.of(1_000L, 81L, 0b10L),    // off the board
                List.of(1_000L, -1L, 0b10L),
                List.of(1_000L, 0L, 1L << 7),   // 7 is never on a 9x9 board
                List.of(1_000L, 0L, -1L),
                List.of(1_000L, 0L),
                Arrays.asList(1_000L, null, 0b10L),
                null);
    }

    @ParameterizedTest
    @MethodSource("badNotes")
    void oneBadNoteDropsThemAll(List<Long> bad) {
        assertThat(notes(Arrays.asList(List.of(1_000L, 0L, 0b10L), bad)).noteEdits(SIZE)).isEmpty();
    }

    @Test
    void tooManyNotesAreDropped() {
        List<Long> note = List.of(1_000L, 0L, 0b10L);
        assertThat(notes(Collections.nCopies(SolveSubmission.MAX_NOTE_EDITS, note)).noteEdits(SIZE)).isPresent();
        assertThat(notes(Collections.nCopies(SolveSubmission.MAX_NOTE_EDITS + 1, note)).noteEdits(SIZE)).isEmpty();
    }

    @Test
    void onlyTheTimesOfThisSolvesDigitsAreMarks() {
        SolveLog log = new SolveLog(List.of(new Placement(100, 0, 3), new Placement(200, 1, 0), new Placement(300, 2, 4)), List.of());

        assertThat(notStuck(List.of(300L, 100L, 100L, 200L, 999L)).notStuckIn(log)).containsExactly(100L, 300L);
        assertThat(new SolveSubmission(null, null, null, null, List.of(300L)).takenBackIn(log)).containsExactly(300L);
        assertThat(SolveSubmission.NOTHING.notStuckIn(log)).isEmpty();
        assertThat(notStuck(Arrays.asList(100L, null)).notStuckIn(log)).isEmpty();
        assertThat(notStuck(LongStream.rangeClosed(0, SolveSubmission.MAX_NOT_STUCK).boxed().toList()).notStuckIn(log)).isEmpty();
    }
}
