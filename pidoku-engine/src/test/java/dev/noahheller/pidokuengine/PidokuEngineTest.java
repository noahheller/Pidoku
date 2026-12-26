package dev.noahheller.pidokuengine;

import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PidokuEngineTest {
    @Test
    void versionComesFromTheBuild() {
        assertTrue(PidokuEngine.VERSION.matches("\\d+\\.\\d+\\.\\d+.*"), "unexpected version: " + PidokuEngine.VERSION);
    }

    @Test
    void puzzlesCarryTheEngineVersion() {
        PidokuPuzzle puzzle = new PidokuPuzzle(new int[9][9], new int[9][9]);
        assertEquals(PidokuEngine.VERSION, puzzle.getEngineVersion());
    }
}
