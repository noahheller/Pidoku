package dev.noahheller.pidoku.pidokuapi.common;

import dev.noahheller.pidokuengine.PidokuRules;

import java.util.Arrays;
import java.util.stream.Collectors;

/**
 * A board's notes: one bitmask per cell, bit {@code 1 << d} set when digit {@code d} is penciled
 * in, as the frontend keeps them. Stored comma-separated.
 */
public final class NoteMasks {

    private NoteMasks() {
    }

    /** The notes as stored. */
    public static String encode(int[] notes) {
        return Arrays.stream(notes).mapToObj(Integer::toString).collect(Collectors.joining(","));
    }

    public static int[] decode(String stored) {
        return Arrays.stream(stored.split(",")).mapToInt(Integer::parseInt).toArray();
    }

    /** Every bit a note may use on a board of this size: its playable digits (no 7 or 8 on a 9x9 board). */
    public static int allDigits(PidokuRules rules) {
        int mask = 0;
        for (int d : rules.getUniqueDigits()) {
            mask |= 1 << d;
        }
        return mask;
    }
}
