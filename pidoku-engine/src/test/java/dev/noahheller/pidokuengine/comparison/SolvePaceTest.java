package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Paces on a made-up strip of cells: no solver is involved, so it doesn't need to be a real board. */
class SolvePaceTest {

    private static final int[] GIVENS = {3, 0, 0, 0, 0, 0};
    private static final int[] SOLUTION = {3, 1, 4, 1, 5, 9};

    private static Placement put(long t, int cell) {
        return new Placement(t, cell, SOLUTION[cell]);
    }

    private static SolvePace pace(List<Placement> placements, List<Long> hints, List<NotesSpan> notes) {
        return SolvePace.of(GIVENS, SOLUTION, placements, hints, notes);
    }

    private static List<Long> paces(SolvePace pace) {
        return Arrays.asList(pace.digits().stream().map(SolvePace.Digit::paceMs).toArray(Long[]::new));
    }

    @Test
    void eachDigitTakesTheTimeSinceTheOneBefore() {
        SolvePace p = pace(List.of(put(9_000, 1), put(14_000, 2), put(16_000, 3), put(26_000, 4), put(30_000, 5)), List.of(), List.of());
        // The first is reading the board as much as finding the digit.
        assertEquals(Arrays.asList(null, 5_000L, 2_000L, 10_000L, 4_000L), paces(p));
        assertTrue(p.complete());
    }

    @Test
    void digitsWrittenInARunShareTheTimeTheyTook() {
        SolvePace p = pace(List.of(put(1_000, 1), put(14_000, 2), put(15_000, 3), put(16_000, 4), put(21_000, 5)), List.of(), List.of());
        // 13 s to find the first, and 2 s to write the others: 15 s in all.
        assertEquals(Arrays.asList(null, 5_000L, 5_000L, 5_000L, 5_000L), paces(p));
    }

    @Test
    void aRunWithTheFirstDigitIsntJudgedEither() {
        assertEquals(Arrays.asList(null, null, 9_000L), paces(pace(List.of(put(5_000, 1), put(6_000, 2), put(15_000, 3)), List.of(), List.of())));
    }

    @Test
    void aNotesPassIsLeftOut() {
        SolvePace p = pace(List.of(put(1_000, 1), put(61_000, 2)), List.of(), List.of(new NotesSpan(5_000, 55_000)));
        assertEquals(Arrays.asList(null, 10_000L), paces(p));
    }

    @Test
    void aDigitAfterAHintIsntJudgedAndTheNextOneIs() {
        SolvePace p = pace(List.of(put(1_000, 1), put(20_000, 2), put(26_000, 3)), List.of(10_000L, 12_000L), List.of());
        assertEquals(Arrays.asList(null, null, 6_000L), paces(p));
    }

    @Test
    void aDigitAfterAWrongOneAnEraseOrAGapIsntJudged() {
        SolvePace p = pace(List.of(put(1_000, 1), new Placement(5_000, 2, 9), put(9_000, 2), put(12_000, 3),
                new Placement(13_000, 3, 0), put(20_000, 4), Placement.resumed(50_000), put(55_000, 5)), List.of(), List.of());
        assertEquals(Arrays.asList(null, null, 3_000L, null, null), paces(p));
        // Every cell is there, but not all from one unbroken log.
        assertFalse(p.complete());
    }

    @Test
    void aDigitWrittenAgainCountsTheFirstTime() {
        SolvePace p = pace(List.of(put(1_000, 1), put(4_000, 2), new Placement(5_000, 2, 0), put(9_000, 2), put(12_000, 3)), List.of(), List.of());
        assertEquals(List.of(1, 2, 3), p.digits().stream().map(SolvePace.Digit::cell).toList());
        assertEquals(4_000, p.digits().get(1).t());
        assertFalse(p.complete());
    }

    @Test
    void anEmptyLogHasNoDigits() {
        assertEquals(new SolvePace(List.of(), false), pace(List.of(), List.of(), List.of()));
    }
}
