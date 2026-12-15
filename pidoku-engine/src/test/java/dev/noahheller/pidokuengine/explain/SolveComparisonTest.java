package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.DifficultyProfile;
import dev.noahheller.pidokuengine.PidokuBuilder;
import dev.noahheller.pidokuengine.PidokuPuzzle;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.SolveComparison.Analysed;
import dev.noahheller.pidokuengine.explain.SolveComparison.Placement;
import dev.noahheller.pidokuengine.explain.SolveComparison.Tip;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough.WalkStep;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SolveComparisonTest {

    private static final PidokuRules RULES = rules();
    private static final Duration BUDGET = Duration.ofMillis(300);
    private static PidokuPuzzle hard;

    @BeforeAll
    static void generate() {
        // Seed 3 needs a naked pair and an intersection removal (some hard seeds need none).
        hard = PidokuBuilder.standard(RULES).generate(DifficultyProfile.hard(), 3);
        assertNotNull(hard);
    }

    /** The solver's own route as a player's: its placements, one every 10 seconds. */
    private static List<Placement> solversRoute(PidokuPuzzle puzzle, List<WalkStep> steps) {
        List<Placement> placements = new ArrayList<>();
        long t = 0;
        for (WalkStep step : steps) {
            if (!step.isPlacement()) continue;
            t += 10_000;
            Explanation e = step.explanation();
            placements.add(new Placement(t, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        return placements;
    }

    @Test
    void followingTheSolverLabelsEachDigitWithWhatTheBoardNeeded() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, steps), BUDGET);

        assertTrue(comparison.withinBudget());
        assertEquals(steps.size(), comparison.moves().size());
        boolean sawIndirect = false;
        for (int i = 0; i < steps.size(); i++) {
            Analysed move = comparison.moves().get(i);
            assertTrue(move.correct());
            assertNotNull(move.technique());
            assertEquals(10_000, move.thinkMs());
            if (steps.get(i).notes() == null) {
                // The digits alone showed the solver's single, so the player's is that single.
                assertTrue(move.direct());
                assertEquals(steps.get(i).strategy(), move.technique());
            } else if (!move.direct()) {
                sawIndirect = true;
            }
        }
        assertTrue(sawIndirect, "a hard puzzle has digits that need an elimination first");
        assertTrue(comparison.moves().stream().filter(m -> !m.direct()).anyMatch(m -> !m.technique().placesDigits()),
                "some digit is labelled with the elimination it needed");
    }

    @Test
    void aWrongDigitIsLabelledWithTheMoveTheBoardNeeded() {
        int[][] givens = hard.getPuzzle();
        int cell = firstEmpty(givens);
        int right = hard.getSolution()[cell / 9][cell % 9];
        int wrong = right == 9 ? 6 : 9;
        SolveComparison comparison = SolveComparison.of(RULES, givens, hard.getSolution(),
                List.of(new Placement(5_000, cell, wrong), new Placement(8_000, cell, 0), new Placement(20_000, cell, right)), BUDGET);

        Analysed mistake = comparison.moves().get(0);
        assertFalse(mistake.correct());
        assertEquals(HumanPidokuSolver.nextMove(SolverSearchState.from(RULES, givens)).orElseThrow().strategy(), mistake.technique());
        Analysed erase = comparison.moves().get(1);
        assertTrue(erase.placement().isErase());
        assertNull(erase.technique());
        assertEquals(3_000, erase.thinkMs());
        assertTrue(comparison.moves().get(2).correct());
        assertEquals(12_000, comparison.moves().get(2).thinkMs());
    }

    @Test
    void aDigitAfterTheClockResumedIsTimedFromThere() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = solversRoute(hard, steps);
        Placement first = route.get(0);
        // Twenty minutes elsewhere before the first digit written here.
        List<Placement> log = List.of(Placement.resumed(1_200_000), new Placement(1_205_000, first.cell(), first.digit()));
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET);

        assertEquals(1, comparison.moves().size(), "the marker isn't a move");
        assertEquals(5_000, comparison.moves().get(0).thinkMs());
    }

    @Test
    void aWrongDigitOverACorrectOneTakesItOffTheBoard() {
        int[][] givens = hard.getPuzzle();
        int cell = firstEmpty(givens);
        int right = hard.getSolution()[cell / 9][cell % 9];
        int wrong = right == 9 ? 6 : 9;
        SolveComparison comparison = SolveComparison.of(RULES, givens, hard.getSolution(),
                List.of(new Placement(5_000, cell, right), new Placement(8_000, cell, wrong), new Placement(20_000, cell, right)), BUDGET);

        Analysed again = comparison.moves().get(2);
        assertTrue(again.correct());
        // Judged afresh, not taken for the same digit written twice.
        assertNotNull(again.technique());
        assertNotNull(again.placedBy());
    }

    @Test
    void pastTheBudgetHarderDigitsAreLeftUnknown() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, steps), Duration.ZERO);

        assertFalse(comparison.withinBudget());
        for (Analysed move : comparison.moves()) {
            // Singles need no solver run, so they're labelled whatever the budget.
            if (move.direct()) assertNotNull(move.technique());
            else assertNull(move.technique());
        }
    }

    @Test
    void followingTheSolverCountsEachTechniqueAsOftenAsTheSolverDoes() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, placing), BUDGET);

        // Each elimination is credited once, to the first digit that needed it, so the digits after
        // it are the singles they are: the counts match the solver's step for step.
        Map<StrategyEnum, Integer> yours = new EnumMap<>(StrategyEnum.class);
        for (Analysed move : comparison.moves()) {
            yours.merge(move.placedBy(), 1, Integer::sum);
            for (StrategyEnum found : move.found()) yours.merge(found, 1, Integer::sum);
        }
        assertEquals(walk.useCounts(), yours);
        long indirect = comparison.moves().stream().filter(m -> !m.direct()).count();
        long eliminations = walk.steps().stream().filter(s -> !s.isPlacement()).count();
        assertTrue(indirect > 0 && indirect <= eliminations, "only digits right after an elimination are indirect");
    }

    @Test
    void aLongThinkGetsATipWithTheEasiestMoveOpenThen() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        // A digit that needed an elimination, written first after a minute; then the solver's route, every 5 seconds.
        Explanation far = placing.stream().filter(st -> st.notes() != null).findFirst().orElseThrow().explanation();
        int farCell = far.cell().getRow() * 9 + far.cell().getCol();
        List<Placement> log = new ArrayList<>();
        log.add(new Placement(60_000, farCell, far.digit()));
        long t = 60_000;
        for (WalkStep step : placing) {
            Explanation e = step.explanation();
            int cell = e.cell().getRow() * 9 + e.cell().getCol();
            if (cell == farCell) continue;
            t += 5_000;
            log.add(new Placement(t, cell, e.digit()));
        }
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET);

        assertEquals(1, comparison.tips().size(), "only the minute stands out");
        Tip tip = comparison.tips().getFirst();
        assertEquals(0, tip.move());
        // At the start a single was open elsewhere: easier than the elimination the digit needed.
        HumanPidokuSolver.NextMove first = HumanPidokuSolver.nextMove(SolverSearchState.from(RULES, hard.getPuzzle())).orElseThrow();
        assertEquals(first.strategy(), tip.strategy());
        assertFalse(tip.sameCell());
        assertTrue(tip.easier());
        assertNotNull(tip.explanation().text());
    }

    @Test
    void anEvenSolveGetsNoTips() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        assertTrue(SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, steps), BUDGET).tips().isEmpty());
    }

    private static int firstEmpty(int[][] grid) {
        for (int i = 0; i < 81; i++) if (grid[i / 9][i % 9] == 0) return i;
        throw new AssertionError("no empty cell");
    }
}
