package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidokuengine.PidokuRules;

import java.util.Arrays;
import java.util.stream.Collectors;

/**
 * A co-op board's shared notes (V27): one bitmask per cell, bit {@code d} set when digit {@code d}
 * is pencilled in, as the frontend keeps them. Stored comma-separated.
 */
final class CoopNotes {

    private CoopNotes() {
    }

    /** The notes as stored; all empty for none yet (null). */
    static int[] parse(String stored, int cells) {
        if (stored == null) {
            return new int[cells];
        }
        return Arrays.stream(stored.split(",")).mapToInt(Integer::parseInt).toArray();
    }

    static String format(int[] notes) {
        return Arrays.stream(notes).mapToObj(Integer::toString).collect(Collectors.joining(","));
    }

    /** The bits a note may use on a board of this size: its playable digits (no 7 or 8 on a 9x9 board). */
    static int digitsMask(PidokuRules rules) {
        int mask = 0;
        for (int d : rules.getUniqueDigits()) {
            mask |= 1 << d;
        }
        return mask;
    }

    /**
     * A correct digit has filled the cell: its notes go, and the digit leaves the notes of every
     * row, column and box of the cell that now holds as many of it as pi allows (two for 1 and 5),
     * as placing it in the game does.
     */
    static void clearForFill(PidokuRules rules, int[] values, int[] notes, int cell, int digit) {
        int size = rules.getSize();
        int box = rules.boxDim();
        int row = cell / size;
        int col = cell % size;
        notes[cell] = 0;
        int[][] units = new int[3][size];
        int boxRow = row / box * box;
        int boxCol = col / box * box;
        for (int k = 0; k < size; k++) {
            units[0][k] = row * size + k;
            units[1][k] = k * size + col;
            units[2][k] = (boxRow + k / box) * size + boxCol + k % box;
        }
        for (int[] unit : units) {
            int count = 0;
            for (int i : unit) {
                if (values[i] == digit) {
                    count++;
                }
            }
            if (count < rules.getDigitFrequency(digit)) {
                continue;
            }
            for (int i : unit) {
                notes[i] &= ~(1 << digit);
            }
        }
    }
}
