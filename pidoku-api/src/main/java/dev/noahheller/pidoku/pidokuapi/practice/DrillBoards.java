package dev.noahheller.pidoku.pidokuapi.practice;

import java.util.Arrays;
import java.util.stream.Collectors;

/** The stored form of a drill's notes ({@code drills.notes}): each cell's bitmask, comma-separated. */
final class DrillBoards {

    private DrillBoards() {
    }

    static String encodeNotes(int[] notes) {
        return Arrays.stream(notes).mapToObj(Integer::toString).collect(Collectors.joining(","));
    }

    static int[] decodeNotes(String encoded) {
        return Arrays.stream(encoded.split(",")).mapToInt(Integer::parseInt).toArray();
    }
}
