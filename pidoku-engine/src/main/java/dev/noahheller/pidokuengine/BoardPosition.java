package dev.noahheller.pidokuengine;

public class BoardPosition {
    private final int row;
    private final int col;

    public BoardPosition(int row, int col) {
        this.row = row;
        this.col = col;
    }

    /** The cell at a row-major index: left to right, then top to bottom. */
    public static BoardPosition ofIndex(int index, int size) {
        return new BoardPosition(index / size, index % size);
    }

    /** Its row-major index on a board of this size, as {@link #ofIndex} takes. */
    public int index(int size) {
        return row * size + col;
    }

    public int getRow() {
        return row;
    }

    public int getCol() {
        return col;
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof BoardPosition other && row == other.row && col == other.col;
    }

    @Override
    public int hashCode() {
        return 31 * row + col;
    }

    @Override
    public String toString() {
        return "(" + row + "," + col + ")";
    }
}
