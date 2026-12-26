package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidokuengine.PidokuRules;

/**
 * A co-op board's shared notes (V27), as {@link NoteMasks}.
 */
final class CoopNotes {

    private CoopNotes() {
    }

    /** The notes as stored; all empty for none yet (null). */
    static int[] parse(String stored, int cells) {
        if (stored == null) {
            return new int[cells];
        }
        return NoteMasks.decode(stored);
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
