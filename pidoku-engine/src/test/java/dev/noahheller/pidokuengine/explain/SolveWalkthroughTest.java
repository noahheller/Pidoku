package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough.WalkStep;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.utils.ArrayUtils;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SolveWalkthroughTest {

    private static final PidokuRules RULES = rules();
    private static final List<PidokuPuzzle> PUZZLES = new ArrayList<>();

    @BeforeAll
    static void generate() {
        PidokuBuilder builder = PidokuBuilder.standard(RULES);
        for (DifficultyProfile profile : List.of(DifficultyProfile.easy(), DifficultyProfile.medium(), DifficultyProfile.hard())) {
            for (long seed = 1; seed <= 3; seed++) {
                PidokuPuzzle puzzle = builder.generate(profile, seed);
                assertNotNull(puzzle, profile + " seed " + seed);
                PUZZLES.add(puzzle);
            }
        }
    }

    @Test
    void followingThePlacementsSolvesThePuzzle() {
        for (PidokuPuzzle puzzle : PUZZLES) {
            SolveWalkthrough walk = SolveWalkthrough.of(RULES, puzzle.getPuzzle());
            assertTrue(walk.solved());
            int[][] board = ArrayUtils.copy(puzzle.getPuzzle());
            for (WalkStep step : walk.steps()) {
                if (!step.isPlacement()) continue;
                Explanation e = step.explanation();
                assertEquals(PidokuRules.EMPTY, board[e.cell().getRow()][e.cell().getCol()]);
                board[e.cell().getRow()][e.cell().getCol()] = e.digit();
            }
            assertArrayEquals(puzzle.getSolution(), board);
        }
    }

    @Test
    void takesTheSolversRoute() {
        for (PidokuPuzzle puzzle : PUZZLES) {
            SolveWalkthrough walk = SolveWalkthrough.of(RULES, puzzle.getPuzzle());
            List<SolveTrace.Step> trace = puzzle.getSolveTrace().getSteps();
            assertEquals(trace.size(), walk.steps().size());
            for (int i = 0; i < trace.size(); i++) {
                assertEquals(trace.get(i).getStrategy(), walk.steps().get(i).strategy());
                assertEquals(trace.get(i).getCost(), walk.steps().get(i).cost());
            }
            assertEquals(puzzle.getSolveTrace().getAllUseCounts(), walk.useCounts());
            assertEquals(puzzle.getSolveTrace().getBottleneckSteps(), walk.bottlenecks());
            assertEquals(puzzle.getSolveTrace().getMaxStepCost(), walk.steps().get(walk.hardestIndex()).cost());
        }
    }

    @Test
    void keyStepsAreTheEliminationsWhatTheyOpenTheBottlenecksAndTheHardest() {
        boolean sawElimination = false;
        for (PidokuPuzzle puzzle : PUZZLES) {
            SolveWalkthrough walk = SolveWalkthrough.of(RULES, puzzle.getPuzzle());
            List<WalkStep> steps = walk.steps();
            assertTrue(steps.get(walk.hardestIndex()).key());
            assertTrue(steps.stream().anyMatch(s -> !s.key()), "most singles aren't key");
            for (int i = 0; i < steps.size(); i++) {
                WalkStep step = steps.get(i);
                if (!step.isPlacement()) {
                    sawElimination = true;
                    assertTrue(step.key());
                    assertNotNull(step.notes(), "an elimination is made on the notes");
                    if (i + 1 < steps.size()) assertTrue(steps.get(i + 1).key(), "what an elimination opens up is key");
                }
                if (step.isBottleneck()) assertTrue(step.key());
                if (step.isPlacement() && step.notes() != null) {
                    // A single shown on the notes: they still have its digit in its cell.
                    Explanation e = step.explanation();
                    assertTrue((step.notes()[e.cell().getRow() * 9 + e.cell().getCol()] & (1 << e.digit())) != 0);
                }
            }
        }
        assertTrue(sawElimination, "the hard puzzles need eliminations");
    }

    @Test
    void singlesFromTheDigitsAloneHaveNoNotes() {
        for (PidokuPuzzle puzzle : PUZZLES) {
            // Nothing has been eliminated before the first step, so a single there needs no notes.
            WalkStep first = SolveWalkthrough.of(RULES, puzzle.getPuzzle()).steps().getFirst();
            if (first.isPlacement()) assertNull(first.notes());
        }
    }

    @Test
    void brokenGivensHaveNoSteps() {
        int[][] broken = new int[9][9];
        broken[0][0] = 3;
        broken[0][1] = 3;
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, broken);
        assertFalse(walk.solved());
        assertTrue(walk.steps().isEmpty());
        assertEquals(-1, walk.hardestIndex());
    }
}
