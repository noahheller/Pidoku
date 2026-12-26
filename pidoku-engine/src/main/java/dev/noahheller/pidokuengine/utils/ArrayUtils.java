package dev.noahheller.pidokuengine.utils;

import java.util.Arrays;

public final class ArrayUtils {

    private ArrayUtils() {
    }

    /** A copy of {@code original} that shares none of its rows. */
    public static int[][] copy(int[][] original) {
        int[][] copy = new int[original.length][];
        for (int i = 0; i < original.length; i++) {
            copy[i] = original[i].clone();
        }
        return copy;
    }

    /** The grid's values row by row. */
    public static int[] flatten(int[][] grid) {
        return Arrays.stream(grid).flatMapToInt(Arrays::stream).toArray();
    }

    /** The {@code size} x {@code size} grid with these values, row by row. */
    public static int[][] toGrid(int[] values, int size) {
        int[][] grid = new int[size][];
        for (int row = 0; row < size; row++) grid[row] = Arrays.copyOfRange(values, row * size, (row + 1) * size);
        return grid;
    }
}
