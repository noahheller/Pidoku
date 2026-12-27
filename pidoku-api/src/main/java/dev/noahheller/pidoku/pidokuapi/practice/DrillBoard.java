package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.searching.SolverSearchState;

/**
 * A drill's board as it's stored.
 *
 * @param digits as {@link Grids} encodes them
 * @param notes  the notes shown on it, as {@link NoteMasks} encodes them
 */
record DrillBoard(int size, String digits, String notes) {

    /** The board for the engine: its digits, with only the candidates the notes keep. */
    SolverSearchState state() {
        return Drill.state(new PidokuRules(size), Grids.toGrid(cells(), size), noteMasks());
    }

    int[] cells() {
        return Grids.toCells(digits);
    }

    int[] noteMasks() {
        return NoteMasks.decode(notes);
    }
}
