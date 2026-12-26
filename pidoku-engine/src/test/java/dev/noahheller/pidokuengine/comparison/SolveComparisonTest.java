package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Mistake;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesCheck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesPass;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Tip;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Why;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough.WalkStep;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.utils.ArrayUtils;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.IntBinaryOperator;
import java.util.stream.Collectors;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, steps)), BUDGET);

        assertTrue(comparison.withinBudget());
        assertEquals(steps.size(), comparison.moves().size());
        boolean sawIndirect = false;
        for (int i = 0; i < steps.size(); i++) {
            Analyzed move = comparison.moves().get(i);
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
                "some digit is labeled with the elimination it needed");
    }

    @Test
    void aWrongDigitIsLabeledWithTheMoveTheBoardNeeded() {
        int[][] givens = hard.getPuzzle();
        int cell = firstEmpty(givens);
        int right = hard.getSolution()[cell / 9][cell % 9];
        int wrong = right == 9 ? 6 : 9;
        SolveComparison comparison = SolveComparison.of(RULES, givens, hard.getSolution(),
                PlayerLog.of(List.of(new Placement(5_000, cell, wrong), new Placement(8_000, cell, 0), new Placement(20_000, cell, right))), BUDGET);

        Analyzed mistake = comparison.moves().get(0);
        assertFalse(mistake.correct());
        assertEquals(HumanPidokuSolver.nextMove(SolverSearchState.from(RULES, givens)).orElseThrow().strategy(), mistake.technique());
        Analyzed erase = comparison.moves().get(1);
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET);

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
                PlayerLog.of(List.of(new Placement(5_000, cell, right), new Placement(8_000, cell, wrong), new Placement(20_000, cell, right))), BUDGET);

        Analyzed again = comparison.moves().get(2);
        assertTrue(again.correct());
        // Judged afresh, not taken for the same digit written twice.
        assertNotNull(again.technique());
        assertNotNull(again.placedBy());
    }

    @Test
    void pastTheBudgetHarderDigitsAreLeftUnknown() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, steps)), Duration.ZERO);

        assertFalse(comparison.withinBudget());
        for (Analyzed move : comparison.moves()) {
            // Singles need no solver run, so they're labeled whatever the budget.
            if (move.direct()) assertNotNull(move.technique());
            else assertNull(move.technique());
        }
    }

    @Test
    void followingTheSolverCountsEachTechniqueAsTheSolverDoesLessWhatNoDigitNeeded() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, placing)), BUDGET);

        // One single per digit, and each elimination credited once, to the first digit that needed
        // it, so the digits after it are the singles they are.
        Map<StrategyEnum, Integer> yours = new EnumMap<>(StrategyEnum.class);
        int singles = 0;
        for (Analyzed move : comparison.moves()) {
            yours.merge(move.placedBy(), 1, Integer::sum);
            singles++;
            for (StrategyEnum found : move.found()) yours.merge(found, 1, Integer::sum);
        }
        assertEquals(placing.size(), singles);
        // Only eliminations a digit depended on are credited, so never more than the solver made.
        for (Map.Entry<StrategyEnum, Integer> e : yours.entrySet()) {
            if (e.getKey().placesDigits()) continue;
            assertTrue(e.getValue() <= walk.useCounts().getOrDefault(e.getKey(), 0), e.getKey() + " credited more than the solver made");
        }
        // Each credited elimination is one of the solver's, with what it removed, in the solver's order.
        List<Set<String>> solversRemoved = walk.steps().stream().filter(s -> !s.isPlacement())
                .map(s -> s.explanation().eliminations().stream().map(c -> (c.position().getRow() * 9 + c.position().getCol()) + ":" + c.value()).collect(Collectors.toSet()))
                .toList();
        List<Set<String>> creditedRemoved = comparison.moves().stream().flatMap(m -> m.removed().stream())
                .map(cs -> cs.stream().map(c -> (c.position().getRow() * 9 + c.position().getCol()) + ":" + c.value()).collect(Collectors.toSet()))
                .toList();
        int at = 0;
        for (Set<String> credited : creditedRemoved) {
            while (at < solversRemoved.size() && !solversRemoved.get(at).equals(credited)) at++;
            assertTrue(at < solversRemoved.size(), "credited an elimination the solver didn't make, or out of order");
            at++;
        }
        assertFalse(creditedRemoved.isEmpty());
        assertTrue(comparison.moves().stream().anyMatch(m -> !m.direct()), "a hard puzzle has digits that need an elimination first");
    }

    @Test
    void anEliminationNoDigitNeededIsntCredited() {
        // On seed 3 the solver makes a naked pair, finds no single, and goes on to an intersection
        // removal that doesn't read anything the pair cleared: the pair was a dead end.
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        assertEquals(List.of(StrategyEnum.NAKED_PAIR, StrategyEnum.INTERSECTION_REMOVAL),
                walk.steps().stream().filter(s -> !s.isPlacement()).map(WalkStep::strategy).toList());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, placing)), BUDGET);

        List<StrategyEnum> credited = comparison.moves().stream().flatMap(m -> m.found().stream()).toList();
        assertEquals(List.of(StrategyEnum.INTERSECTION_REMOVAL), credited);
    }

    @Test
    void eachDigitSaysWhatTheBoardOfferedJustBeforeIt() {
        List<WalkStep> placing = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, placing)), BUDGET);

        boolean pastElimination = false;
        for (Analyzed move : comparison.moves()) {
            assertNotNull(move.before());
            assertNotNull(move.before().easiest());
            if (move.direct()) {
                assertTrue(move.before().options() > 0);
                assertTrue(move.before().cell() >= 0);
                // Until the first elimination the player's board is the solver's, and the solver
                // always takes the cheapest single. (After it, the solver's board can keep an
                // elimination no digit needed, which can make a different single the cheapest.)
                if (!pastElimination) assertTrue(move.cheapest(), "the solver's own single is the cheapest open");
            } else {
                pastElimination = true;
                // A digit that needed an elimination came where no single was open.
                assertEquals(0, move.before().options());
                assertEquals(-1, move.before().cell());
                assertFalse(move.before().easiest().placesDigits());
            }
        }
        // Row by row instead: some digits are singles, but not the cheapest one open.
        List<Placement> rows = new ArrayList<>();
        long t = 0;
        for (int i = 0; i < 81; i++) if (hard.getPuzzle()[i / 9][i % 9] == 0) rows.add(new Placement(t += 5_000, i, hard.getSolution()[i / 9][i % 9]));
        SolveComparison byRows = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(rows), BUDGET);
        assertTrue(byRows.moves().stream().anyMatch(m -> m.direct() && !m.cheapest()));
        // ...and some needed eliminations while a single was open elsewhere.
        assertTrue(byRows.moves().stream().anyMatch(m -> !m.direct() && m.before() != null && m.before().options() > 0));
    }

    @Test
    void thePlayersNotesCountAsTheBoardTheyHad() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> steps = walk.steps();
        int firstElimination = 0;
        while (steps.get(firstElimination).isPlacement()) firstElimination++;
        int digitAfter = firstElimination;
        while (!steps.get(digitAfter).isPlacement()) digitAfter++;
        // The solver's digits up to its first elimination, then the digit that opens up.
        List<Placement> log = new ArrayList<>();
        long t = 0;
        for (int i = 0; i <= digitAfter; i++) {
            if (!steps.get(i).isPlacement()) continue;
            Explanation e = steps.get(i).explanation();
            log.add(new Placement(t += 10_000, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        Analyzed without = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET).moves().getLast();
        assertFalse(without.direct(), "on the digits alone it needs the elimination");
        assertFalse(without.found().isEmpty());

        // With notes that already show the solver's candidates then (the eliminations made), it's a
        // single on the board they had, and the elimination is still credited for their notes to back up.
        int[] candidates = steps.get(digitAfter).notes();
        assertNotNull(candidates);
        List<SolveComparison.NoteEdit> notes = new ArrayList<>();
        long noteAt = log.getLast().t() - 1_000;
        for (int cell = 0; cell < 81; cell++) if (candidates[cell] != 0) notes.add(new SolveComparison.NoteEdit(noteAt, cell, candidates[cell]));
        Analyzed with = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withNotes(notes), BUDGET).moves().getLast();
        assertTrue(with.direct());
        assertTrue(with.before().options() > 0);
        assertEquals(without.found(), with.found());
        assertEquals(without.technique(), with.technique());

        // Notes that leave out a cell's own digit are a slip of the player's, not a deduction: ignored.
        Placement last = log.getLast();
        int cell = last.cell();
        List<SolveComparison.NoteEdit> wrong = List.of(new SolveComparison.NoteEdit(noteAt, cell, (1 << 9) | (1 << 6) & ~(1 << last.digit())));
        Analyzed ignored = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withNotes(wrong), BUDGET).moves().getLast();
        assertFalse(ignored.direct());
    }

    @Test
    void aTipCarriesItsBoardAndEveryMoveThatFindsIt() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = new ArrayList<>(solversRoute(hard, placing));
        // A minute before the tenth digit.
        for (int i = 9; i < log.size(); i++) log.set(i, new Placement(log.get(i).t() + 60_000, log.get(i).cell(), log.get(i).digit()));
        Tip tip = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET).tips().getFirst();

        assertEquals(9, tip.move());
        assertEquals(81, tip.board().length);
        for (int i = 0; i < 9; i++) assertTrue(tip.board()[log.get(i).cell()] != 0, "the digits written by then are on the board");
        assertEquals(0, tip.board()[log.get(9).cell()]);
        // The tip's own move is among the answers; for a digit, any single is.
        Explanation e = tip.explanation();
        assertTrue(tip.answers().stream().anyMatch(m -> m.isPlacement() && m.getPosition().equals(e.cell()) && m.getValue() == e.digit()));
        assertTrue(tip.answers().stream().allMatch(m -> m.isPlacement()));
    }

    @Test
    void followingTheSolverCountsTheSameWhateverTheBudget() {
        // Sanity: crediting only what each digit needs never makes a digit unknown.
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, placing)), BUDGET);
        assertTrue(comparison.withinBudget());
        assertTrue(comparison.moves().stream().allMatch(m -> m.technique() != null && m.placedBy() != null));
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET);

        assertEquals(1, comparison.tips().size(), "only the minute stands out");
        Tip tip = comparison.tips().getFirst();
        assertEquals(0, tip.move());
        // At the start a single was open elsewhere: easier than the elimination the digit needed.
        HumanPidokuSolver.NextMove first = HumanPidokuSolver.nextMove(SolverSearchState.from(RULES, hard.getPuzzle())).orElseThrow();
        assertEquals(first.strategy(), tip.strategy());
        assertFalse(tip.sameCell());
        assertTrue(tip.easier());
        assertNotNull(tip.explanation().text());
        // Stuck there, though a single was open: not an elimination's fault.
        assertEquals(List.of(new Stuck(0, 60_000, Unstuck.FOUND, first.strategy(), false, 1)), comparison.stuck());
    }

    @Test
    void aTipAtAnEliminationCarriesTheSolversMovesOnToADigit() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps();
        int firstElimination = 0;
        while (steps.get(firstElimination).isPlacement()) firstElimination++;
        // The solver's digits every 5 seconds, with a minute's think at its first elimination.
        List<Placement> log = new ArrayList<>();
        long t = 0;
        int stuckAt = -1;
        for (int i = 0; i < steps.size(); i++) {
            if (!steps.get(i).isPlacement()) continue;
            boolean stuck = stuckAt < 0 && i > firstElimination;
            if (stuck) stuckAt = log.size();
            t += stuck ? 60_000 : 5_000;
            Explanation e = steps.get(i).explanation();
            log.add(new Placement(t, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET);

        Tip tip = comparison.tips().getFirst();
        assertEquals(stuckAt, tip.move());
        // The tip and its moves are the solver's own steps from there, up to the digit they open up.
        List<StrategyEnum> route = new ArrayList<>();
        route.add(tip.strategy());
        tip.then().forEach(next -> route.add(next.strategy()));
        int nextDigit = firstElimination;
        while (!steps.get(nextDigit).isPlacement()) nextDigit++;
        assertEquals(steps.subList(firstElimination, nextDigit + 1).stream().map(WalkStep::strategy).toList(), route);
        assertTrue(tip.then().getLast().sameCell(), "the digit they open up is the one the player wrote");
        for (Tip next : tip.then()) {
            assertEquals(stuckAt, next.move());
            assertTrue(next.then().isEmpty());
            assertNotNull(next.notes(), "on the board after an elimination, every move needs the candidates");
        }
        // Stuck where the singles had run out: the way on was the solver's elimination.
        assertEquals(List.of(new Stuck(stuckAt, 60_000, Unstuck.FOUND, steps.get(firstElimination).strategy(), true, 1)), comparison.stuck());
    }

    @Test
    void anEvenSolveGetsNoTips() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        assertTrue(SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(solversRoute(hard, steps)), BUDGET).tips().isEmpty());
    }

    @Test
    void hintStepsGoToTheNextRightDigit() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = solversRoute(hard, steps);
        // A minute's think before the third digit, with three hint steps in it; a wrong digit before
        // the fifth, after a hint step: the hint is still up, so it goes to the fifth.
        List<Placement> log = new ArrayList<>();
        long shift = 0;
        List<Long> hints = new ArrayList<>();
        for (int i = 0; i < route.size(); i++) {
            Placement p = route.get(i);
            if (i == 2) {
                shift += 60_000;
                hints.addAll(List.of(p.t() + shift - 30_000, p.t() + shift - 20_000, p.t() + shift - 10_000));
            }
            if (i == 4) {
                hints.add(p.t() + shift - 8_000);
                int right = p.digit();
                log.add(new Placement(p.t() + shift - 5_000, p.cell(), right == 9 ? 6 : 9));
            }
            log.add(new Placement(p.t() + shift, p.cell(), p.digit()));
        }
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withHints(hints), BUDGET);

        assertEquals(0, comparison.moves().get(1).hintSteps());
        assertEquals(3, comparison.moves().get(2).hintSteps());
        assertFalse(comparison.moves().get(4).correct());
        assertEquals(0, comparison.moves().get(4).hintSteps(), "a wrong digit doesn't use up the hint");
        assertEquals(1, comparison.moves().get(5).hintSteps());
        // Both hinted digits are places the player got stuck, the minute first; the quick wrong digit isn't.
        assertEquals(List.of(2, 5), comparison.stuck().stream().map(Stuck::move).toList());
        assertTrue(comparison.stuck().stream().allMatch(st -> st.unstuck() == Unstuck.HINT));
        // Each has its board to try: from just before the digit, without it (or the wrong one).
        assertEquals(List.of(2, 5), comparison.tips().stream().map(Tip::move).toList());
        for (Tip tip : comparison.tips()) {
            Placement p = comparison.moves().get(tip.move()).placement();
            assertEquals(0, tip.board()[p.cell()]);
            assertTrue(tip.sameCell(), "on the solver's route, the easiest move is the digit written");
            assertTrue(finds(tip, p.cell(), p.digit()));
        }
        assertEquals(List.of(2, 4), comparison.tips().stream().map(tip -> filled(tip.board()) - filled(hard.getPuzzle())).toList());
    }

    private static boolean finds(Tip tip, int cell, int digit) {
        return tip.answers().stream().anyMatch(m -> m.isPlacement() && m.getValue() == digit
                && m.getPosition().getRow() * 9 + m.getPosition().getCol() == cell);
    }

    private static int filled(int[] board) {
        return (int) Arrays.stream(board).filter(v -> v != 0).count();
    }

    private static int filled(int[][] board) {
        return Arrays.stream(board).mapToInt(SolveComparisonTest::filled).sum();
    }

    @Test
    void aHintedDigitsBoardIsFromBeforeWhatTheHintShowedWentIntoTheNotes() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps();
        int firstElimination = 0;
        while (steps.get(firstElimination).isPlacement()) firstElimination++;
        int digitAfter = firstElimination;
        while (!steps.get(digitAfter).isPlacement()) digitAfter++;
        List<Placement> log = new ArrayList<>();
        long t = 0;
        for (int i = 0; i <= digitAfter; i++) {
            if (!steps.get(i).isPlacement()) continue;
            Explanation e = steps.get(i).explanation();
            t += i == digitAfter ? 60_000 : 5_000;
            log.add(new Placement(t, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        // Forty seconds in, a hint shows the elimination; the player takes it out of their notes, tries a
        // wrong digit first, and writes the digit it opens up.
        Placement last = log.removeLast();
        long hintAt = last.t() - 20_000;
        int[] before = steps.get(firstElimination).notes(), after = steps.get(digitAfter).notes();
        List<NoteEdit> notes = new ArrayList<>();
        for (int cell = 0; cell < 81; cell++) if (before[cell] != 0) notes.add(new NoteEdit(1, cell, before[cell]));
        for (int cell = 0; cell < 81; cell++) if (after[cell] != before[cell]) notes.add(new NoteEdit(hintAt + 1_000, cell, after[cell]));
        log.add(new Placement(last.t() - 5_000, last.cell(), last.digit() == 9 ? 6 : 9));
        log.add(last);
        SolveComparison hinted = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withHints(List.of(hintAt)).withNotes(notes), BUDGET);

        Tip tip = hinted.tips().getFirst();
        assertEquals(log.size() - 1, tip.move());
        assertEquals(steps.get(firstElimination).strategy(), tip.strategy(), "what the hint showed is still there to find");
        assertArrayEquals(before, tip.notes());
        // Had they got there alone, the same notes would be their own: the way on is the digit.
        SolveComparison alone = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(),
                PlayerLog.of(log.stream().filter(p -> p.t() != last.t() - 5_000).toList()).withNotes(notes), BUDGET);
        assertTrue(alone.tips().getFirst().strategy().placesDigits());
        // A log from the account has no notes, and its board is the same but for what they left out.
        SolveComparison kept = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withHints(List.of(hintAt)), BUDGET);
        assertEquals(tip.strategy(), kept.tips().getFirst().strategy());
        assertArrayEquals(tip.board(), kept.tips().getFirst().board());
    }

    /** A digit other than the right one the digits still allow in {@code cell} once the first {@code count} of the route are in; 0 for none. */
    private static int wrongCandidate(List<Placement> route, int count, int cell) {
        int[][] board = ArrayUtils.copy(hard.getPuzzle());
        for (Placement p : route.subList(0, count)) board[p.cell() / 9][p.cell() % 9] = p.digit();
        int left = SolverSearchState.from(RULES, board).candidateMask(cell / 9, cell % 9) & ~(1 << hard.getSolution()[cell / 9][cell % 9]);
        return left == 0 ? 0 : Integer.numberOfTrailingZeros(left);
    }

    @Test
    void aLongThinkThatEndedInAWrongDigitGetsTheBoardFromBeforeIt() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = solversRoute(hard, steps);
        // The first digit the solver finds whose cell the digits still allow another in.
        int at = 0;
        while (wrongCandidate(route, at, route.get(at).cell()) == 0) at++;
        int cell = route.get(at).cell(), wrong = wrongCandidate(route, at, route.get(at).cell());
        for (long secondThink : new long[]{40_000, 90_000}) {
            // A minute, then the wrong digit; then the right one, after another long think.
            List<Placement> log = new ArrayList<>(route.subList(0, at));
            long t = at * 10_000L + 60_000;
            log.add(new Placement(t, cell, wrong));
            t += secondThink;
            log.add(new Placement(t, cell, route.get(at).digit()));
            // The rest at their usual pace.
            for (Placement p : route.subList(at + 1, route.size())) log.add(new Placement(t += 10_000, p.cell(), p.digit()));
            SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET);

            boolean wrongLonger = secondThink < 60_000;
            assertEquals(wrongLonger ? List.of(Unstuck.GUESS, Unstuck.FOUND) : List.of(Unstuck.FOUND, Unstuck.GUESS),
                    comparison.stuck().stream().map(Stuck::unstuck).toList());
            // The same move was open both times: one tip, on the longer.
            assertEquals(1, comparison.tips().size());
            Tip tip = comparison.tips().getFirst();
            assertEquals(wrongLonger ? at : at + 1, tip.move());
            assertEquals(0, tip.board()[cell], "without the wrong digit");
            assertTrue(finds(tip, cell, route.get(at).digit()));
            assertFalse(finds(tip, cell, wrong), "the wrong digit is never the answer");
            // The way on is in the very cell, but not with the digit that went in.
            assertEquals(!wrongLonger, tip.sameCell());
            assertFalse(tip.easier());
        }
    }

    @Test
    void aWrongDigitWhereTheSinglesHadRunOutHasNothingToCompareTheWayOnWith() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps();
        int firstElimination = 0;
        while (steps.get(firstElimination).isPlacement()) firstElimination++;
        List<Placement> log = new ArrayList<>(solversRoute(hard, steps.subList(0, firstElimination)));
        List<Placement> before = List.copyOf(log);
        int cell = 0;
        while (steps.get(firstElimination).notes()[cell] == 0 || wrongCandidate(before, before.size(), cell) == 0) cell++;
        log.add(new Placement(log.size() * 10_000L + 60_000, cell, wrongCandidate(before, before.size(), cell)));
        Tip tip = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), BUDGET).tips().getFirst();

        assertEquals(before.size(), tip.move());
        assertEquals(steps.get(firstElimination).strategy(), tip.strategy());
        assertFalse(tip.then().isEmpty());
        // The single the elimination opens up isn't "easier" than a digit that was wrong.
        assertFalse(tip.easier());
        for (Tip next : tip.then()) assertFalse(next.easier() || next.sameCell());
    }

    @Test
    void theThreeLongestMomentsGetTheBoardsWhicheverWayTheyEnded() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = solversRoute(hard, steps);
        int guessAt = 8;
        while (wrongCandidate(route, guessAt, route.get(guessAt).cell()) == 0) guessAt++;
        // On their own after 50 s, with a hint after 60, wrong after 70 (put right 10 s later), on their own after 80.
        Map<Integer, Long> thinks = Map.of(2, 50_000L, 5, 60_000L, guessAt, 70_000L, guessAt + 3, 80_000L);
        List<Placement> log = new ArrayList<>();
        List<Long> hints = new ArrayList<>();
        long t = 0;
        for (int i = 0; i < route.size(); i++) {
            Placement p = route.get(i);
            t += thinks.getOrDefault(i, 10_000L);
            if (i == 5) hints.add(t - 5_000);
            if (i == guessAt) {
                log.add(new Placement(t, p.cell(), wrongCandidate(route, i, p.cell())));
                t += 10_000;
            }
            log.add(new Placement(t, p.cell(), p.digit()));
        }
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withHints(hints), BUDGET);

        assertEquals(List.of(Unstuck.FOUND, Unstuck.GUESS, Unstuck.HINT, Unstuck.FOUND), comparison.stuck().stream().map(Stuck::unstuck).toList());
        assertEquals(SolveComparison.MAX_TIPS, comparison.tips().size());
        assertEquals(comparison.stuck().stream().limit(3).map(Stuck::move).toList(), comparison.tips().stream().map(Tip::move).toList());
        assertEquals(List.of(guessAt + 4, guessAt, 5), comparison.tips().stream().map(Tip::move).toList());
    }

    @Test
    void aLongThinkThatEndsInAGuessIsStuckButASlipIsJustWrong() {
        int[][] givens = hard.getPuzzle();
        int cell = firstEmpty(givens);
        int row = cell / 9, col = cell % 9;
        int right = hard.getSolution()[row][col];
        int allowed = SolverSearchState.from(RULES, givens).candidateMask(row, col);
        int guess = -1, slip = -1;
        for (int d : RULES.getUniqueDigits()) {
            if (d == right) continue;
            if ((allowed & (1 << d)) != 0) guess = d;
            else slip = d;
        }
        assertTrue(guess > 0 && slip > 0, "the first empty cell has another candidate and a digit its units rule out");
        for (int wrong : new int[]{guess, slip}) {
            // A minute's think, then the wrong digit, put right 12 seconds later.
            SolveComparison comparison = SolveComparison.of(RULES, givens, hard.getSolution(),
                    PlayerLog.of(List.of(new Placement(60_000, cell, wrong), new Placement(72_000, cell, right))), BUDGET);
            if (wrong == guess) {
                Stuck stuck = comparison.stuck().getFirst();
                assertEquals(0, stuck.move());
                assertEquals(Unstuck.GUESS, stuck.unstuck());
                assertFalse(stuck.elimination(), "the start of a hard puzzle has singles open");
            } else {
                assertTrue(comparison.stuck().isEmpty(), "a slip is a wrong digit, not being stuck");
            }
        }
    }

    /** The solver's route every 10 seconds, but with {@code gap} before digit {@code at} and the {@code together - 1} after it a second apart. */
    private static List<Placement> withAFind(List<Placement> route, int at, long gap, int together) {
        List<Placement> log = new ArrayList<>();
        long t = 0;
        for (int i = 0; i < route.size(); i++) {
            t += i == at ? gap : i > at && i < at + together ? 1_000 : 10_000;
            log.add(new Placement(t, route.get(i).cell(), route.get(i).digit()));
        }
        return log;
    }

    @Test
    void digitsWrittenTogetherAreOneFindAndShareTheThinkBeforeThem() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = solversRoute(hard, steps);
        // 45 seconds, then three digits: 15 seconds a digit, under the 30 it takes at least. Not stuck.
        SolveComparison three = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(withAFind(route, 5, 45_000, 3)), BUDGET);
        assertEquals(30_000, three.stuckAtMs());
        // For a slower player it's twice their usual: 20 seconds a digit here.
        List<Placement> slower = withAFind(route, 5, 45_000, 1).stream().map(p -> new Placement(p.t() * 2, p.cell(), p.digit())).toList();
        assertEquals(40_000, SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(slower), BUDGET).stuckAtMs());
        assertTrue(three.stuck().isEmpty());
        assertTrue(three.tips().isEmpty());
        // The same 45 seconds before a single digit is.
        SolveComparison one = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(withAFind(route, 5, 45_000, 1)), BUDGET);
        assertEquals(List.of(5), one.stuck().stream().map(Stuck::move).toList());
        // And 90 seconds before three is too, as one moment of three digits, with its tip.
        SolveComparison slow = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(withAFind(route, 5, 90_000, 3)), BUDGET);
        Stuck stuck = slow.stuck().getFirst();
        assertEquals(1, slow.stuck().size());
        assertEquals(5, stuck.move());
        assertEquals(90_000, stuck.thinkMs());
        assertEquals(3, stuck.digits());
        assertEquals(5, slow.tips().getFirst().move());
    }

    @Test
    void fillingInNotesAcrossTheBoardIsntBeingStuck() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> route = withAFind(solversRoute(hard, steps), 0, 240_000, 1);
        // Four minutes before the first digit: notes in every empty cell, from 0:05 to 3:55.
        int[][] givens = hard.getPuzzle();
        SolverSearchState start = SolverSearchState.from(RULES, givens);
        List<NoteEdit> notes = new ArrayList<>();
        long t = 5_000;
        List<Integer> empty = new ArrayList<>();
        for (int cell = 0; cell < 81; cell++) if (givens[cell / 9][cell % 9] == 0) empty.add(cell);
        for (int k = 0; k < empty.size(); k++) {
            int cell = empty.get(k);
            notes.add(new NoteEdit(k == empty.size() - 1 ? 235_000 : t + k * 1_000L, cell, start.candidateMask(cell / 9, cell % 9)));
        }
        SolveComparison withNotes = SolveComparison.of(RULES, givens, hard.getSolution(), PlayerLog.of(route).withNotes(notes), BUDGET);
        assertEquals(List.of(new NotesPass(0, 5_000, 235_000)), withNotes.notesPasses());
        assertTrue(withNotes.stuck().isEmpty(), "ten seconds of thinking once the notes were in");
        assertTrue(withNotes.tips().isEmpty());
        // Without the notes, the four minutes look like being stuck.
        SolveComparison without = SolveComparison.of(RULES, givens, hard.getSolution(), PlayerLog.of(route), BUDGET);
        assertTrue(without.notesPasses().isEmpty());
        assertEquals(240_000, without.stuck().getFirst().thinkMs());
        // A few notes here and there are part of thinking, not a pass.
        SolveComparison few = SolveComparison.of(RULES, givens, hard.getSolution(), PlayerLog.of(route).withNotes(notes.subList(0, 3)), BUDGET);
        assertTrue(few.notesPasses().isEmpty());
        assertEquals(1, few.stuck().size());
    }

    private static SolveComparison withKnown(List<Placement> log, List<NoteEdit> notes, List<NotesSpan> known) {
        return SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withNotes(notes).withKnownPasses(known), BUDGET);
    }

    @Test
    void aNotesPassKnownFromEarlierIsLeftOutWithoutTheNotes() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        // Four minutes before the sixth digit (from 0:50 to 4:50).
        List<Placement> log = withAFind(solversRoute(hard, steps), 5, 240_000, 1);
        assertEquals(List.of(5), withKnown(log, List.of(), List.of()).stuck().stream().map(Stuck::move).toList());

        // Notes for all but 20 seconds of them: not stuck, and found before that very digit.
        SolveComparison noting = withKnown(log, List.of(), List.of(new NotesSpan(60_000, 280_000)));
        assertEquals(List.of(new NotesPass(5, 60_000, 280_000)), noting.notesPasses());
        assertTrue(noting.stuck().isEmpty());
        assertTrue(noting.tips().isEmpty());
        assertEquals(240_000, noting.moves().get(5).thinkMs(), "the think itself is what it was");

        // Notes for some of it: still stuck, but only for the rest.
        SolveComparison some = withKnown(log, List.of(), List.of(new NotesSpan(60_000, 120_000), new NotesSpan(130_000, 170_000)));
        assertEquals(2, some.notesPasses().size());
        assertEquals(140_000, some.stuck().getFirst().thinkMs());

        // A span that isn't within one think isn't this solve's.
        assertTrue(withKnown(log, List.of(), List.of(new NotesSpan(45_000, 280_000), new NotesSpan(280_000, 295_000))).notesPasses().isEmpty());
        // And the notes themselves, when they're at hand, are gone by instead.
        SolveComparison sent = withKnown(log, List.of(new NoteEdit(55_000, log.getLast().cell(), 0b1010)), List.of(new NotesSpan(60_000, 280_000)));
        assertTrue(sent.notesPasses().isEmpty());
        assertEquals(1, sent.stuck().size());
    }

    @Test
    void aKnownNotesPassIsOnlyLeftOutOfTheThinkAfterTheClockResumed() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = new ArrayList<>(withAFind(solversRoute(hard, steps), 5, 240_000, 1));
        // Two of the four minutes were on another device: only the notes after the clock resumed are in the think.
        log.add(5, Placement.resumed(170_000));
        SolveComparison resumed = withKnown(log, List.of(), List.of(new NotesSpan(60_000, 160_000), new NotesSpan(180_000, 280_000)));
        assertEquals(List.of(new NotesPass(5, 180_000, 280_000)), resumed.notesPasses());
        assertEquals(120_000, resumed.moves().get(5).thinkMs());
        assertTrue(resumed.stuck().isEmpty());
    }

    @Test
    void theirWordWinsWhenThePlayerSaysTheyWerentStuck() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = withAFind(solversRoute(hard, steps), 5, 90_000, 1);
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withNotStuck(List.of(log.get(5).t())), BUDGET);
        assertTrue(comparison.stuck().isEmpty());
        assertTrue(comparison.tips().isEmpty());
    }

    private static SolveComparison compare(List<Placement> log, List<Long> hints, List<NoteEdit> notes) {
        return SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log).withHints(hints).withNotes(notes), BUDGET);
    }

    private static Mistake mistakeOf(List<Placement> log, List<NoteEdit> notes, int move) {
        return compare(log, List.of(), notes).moves().get(move).mistake();
    }

    /** A digit other than the cell's own that its row, column and box still allow at the start. */
    private static int guessAt(int cell) {
        int mask = SolverSearchState.from(RULES, hard.getPuzzle()).candidateMask(cell / 9, cell % 9);
        for (int d : RULES.getUniqueDigits()) if ((mask & (1 << d)) != 0 && d != hard.getSolution()[cell / 9][cell % 9]) return d;
        throw new AssertionError("only its own digit fits cell " + cell);
    }

    @Test
    void aWrongDigitTheBoardRuledOutIsASlipAndOneItAllowedAGuess() {
        int cell = firstEmpty(hard.getPuzzle());
        int own = hard.getSolution()[cell / 9][cell % 9];
        int guess = guessAt(cell);
        List<Placement> guessed = List.of(new Placement(5_000, cell, guess), new Placement(9_000, cell, own));
        // No notes at all, and none to tell by: the digits alone say guess.
        assertEquals(new Mistake(Why.GUESS, null, false), mistakeOf(guessed, List.of(), 0));
        assertNull(compare(guessed, List.of(), List.of()).moves().get(1).mistake(), "only a wrong digit has one");
        // Against the player's own notes, when they had left it out; not when they hadn't.
        assertEquals(new Mistake(Why.GUESS, null, true), mistakeOf(guessed, List.of(new NoteEdit(1_000, cell, 1 << own)), 0));
        assertEquals(new Mistake(Why.GUESS, null, false), mistakeOf(guessed, List.of(new NoteEdit(1_000, cell, 1 << own | 1 << guess)), 0));

        // The player's own digits count, wrong ones too: as many copies of it in the row as pi has make it a slip.
        List<Placement> log = new ArrayList<>();
        int row = cell / 9, copies = 0;
        for (int c = 0; c < 9; c++) if (hard.getPuzzle()[row][c] == guess) copies++;
        for (int c = 0; c < 9 && copies < RULES.getDigitFrequency(guess); c++) {
            int other = row * 9 + c;
            if (other == cell || hard.getPuzzle()[row][c] != 0) continue;
            assertEquals(Why.GUESS, mistakeOf(with(log, new Placement(4_000, cell, guess)), List.of(), log.size()).why(), "not every copy is in yet");
            log.add(new Placement(1_000L + log.size(), other, guess));
            copies++;
        }
        log.add(new Placement(5_000, cell, guess));
        assertEquals(new Mistake(Why.SLIP, Unit.row(row), false), mistakeOf(log, List.of(new NoteEdit(500, cell, 1 << own)), log.size() - 1));
        // It's worked out from the digits, whatever the budget.
        assertEquals(Why.SLIP, SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(log), Duration.ZERO).moves().getLast().mistake().why());
    }

    private static List<Placement> with(List<Placement> log, Placement next) {
        List<Placement> all = new ArrayList<>(log);
        all.add(next);
        return all;
    }

    @Test
    void digitsFromElsewhereCanLeaveNoTellingWhyADigitWasWrong() {
        // A wrong digit another cell of its row (not its box or column) turns out to hold.
        int[][] givens = hard.getPuzzle(), solution = hard.getSolution();
        int cell = -1, holder = -1;
        for (int c = 0; c < 81 && cell < 0; c++) {
            if (givens[c / 9][c % 9] != 0) continue;
            int mask = SolverSearchState.from(RULES, givens).candidateMask(c / 9, c % 9);
            for (int o = c / 9 * 9; o < c / 9 * 9 + 9; o++) {
                int d = solution[o / 9][o % 9];
                if (o != c && givens[o / 9][o % 9] == 0 && RULES.getDigitFrequency(d) == 1 && d != solution[c / 9][c % 9] && (mask & (1 << d)) != 0) {
                    cell = c;
                    holder = o;
                }
            }
        }
        int digit = solution[holder / 9][holder % 9];
        Placement wrong = new Placement(5_000, cell, digit);
        assertEquals(Why.GUESS, mistakeOf(List.of(wrong), List.of(), 0).why());
        // The clock resumed before it, and that cell's digit is never written here: it came from another device, maybe before this.
        List<Placement> resumed = List.of(Placement.resumed(1_000), new Placement(61_000, cell, digit));
        assertEquals(new Mistake(Why.UNKNOWN, null, false), mistakeOf(resumed, List.of(new NoteEdit(500, cell, 1)), 0));
        assertTrue(compare(resumed, List.of(), List.of()).stuck().isEmpty(), "a guess only when the board surely allowed it");
        // With every digit but that one written here later (after a restart, say), those weren't there yet; with that one too, it's a guess.
        List<Placement> rest = new ArrayList<>(resumed);
        for (int c = 0; c < 81; c++) if (givens[c / 9][c % 9] == 0 && c != holder) rest.add(new Placement(70_000 + c, c, solution[c / 9][c % 9]));
        assertEquals(Why.UNKNOWN, mistakeOf(rest, List.of(), 0).why());
        assertEquals(Why.GUESS, mistakeOf(with(rest, new Placement(80_000, holder, digit)), List.of(), 0).why());
        // Written here since, before it: a slip for certain.
        assertEquals(new Mistake(Why.SLIP, Unit.row(cell / 9), false),
                mistakeOf(List.of(Placement.resumed(1_000), new Placement(2_000, holder, digit), wrong), List.of(), 1));
    }

    /** The solver's route to a digit that needed the hard puzzle's intersection removal, with that digit's index and what the removal cleared. */
    private record Needing(List<Placement> log, int at, List<Candidate> removed) {

        /** Every cell it cleared with the notes {@code mask} makes of its candidates then, noted a second before the digit. */
        List<NoteEdit> notes(IntBinaryOperator mask) {
            List<NoteEdit> notes = new ArrayList<>();
            int[][] board = board();
            for (int cell : removed.stream().map(c -> c.position().getRow() * 9 + c.position().getCol()).distinct().toList()) {
                notes.add(new NoteEdit(log.get(at).t() - 1_000, cell, mask.applyAsInt(cell, SolverSearchState.from(RULES, board).candidateMask(cell / 9, cell % 9))));
            }
            return notes;
        }

        int[][] board() {
            int[][] board = ArrayUtils.copy(hard.getPuzzle());
            for (Placement p : log.subList(0, at)) board[p.cell() / 9][p.cell() % 9] = p.digit();
            return board;
        }

        /** The candidates the removal cleared from a cell, as a mask. */
        int cleared(int cell) {
            return removed.stream().filter(c -> c.position().getRow() * 9 + c.position().getCol() == cell).mapToInt(c -> 1 << c.value()).reduce(0, (a, b) -> a | b);
        }
    }

    private static Needing needing() {
        List<WalkStep> placing = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = solversRoute(hard, placing);
        List<Analyzed> moves = compare(log, List.of(), List.of()).moves();
        for (int i = 0; i < moves.size(); i++) {
            Analyzed m = moves.get(i);
            if (m.found().equals(List.of(StrategyEnum.INTERSECTION_REMOVAL)) && m.technique() == StrategyEnum.INTERSECTION_REMOVAL) {
                return new Needing(log, i, m.removed().getFirst());
            }
        }
        throw new AssertionError("no digit needed the intersection removal");
    }

    private static NotesCheck checkOf(Needing n, List<NoteEdit> notes) {
        return compare(n.log(), List.of(), notes).moves().get(n.at()).check();
    }

    private static final NotesCheck NOTHING = new NotesCheck(List.of(), null, 0);
    private static final NotesCheck CREDITED = new NotesCheck(List.of(StrategyEnum.INTERSECTION_REMOVAL), null, 0);

    @Test
    void anEliminationIsThePlayersOnceTheirNotesShowIt() {
        Needing n = needing();
        assertEquals(CREDITED, checkOf(n, n.notes((cell, mask) -> mask & ~n.cleared(cell))));

        // Their notes still held what it rules out: they got past it without it (a guess, or in their head).
        List<NoteEdit> holding = n.notes((cell, mask) -> mask);
        assertEquals(new NotesCheck(List.of(), StrategyEnum.INTERSECTION_REMOVAL, 0), checkOf(n, holding));

        // It's carried on, and counts at the first digit after it turns up in the notes.
        List<NoteEdit> later = new ArrayList<>(holding);
        int next = n.at() + 1;
        for (NoteEdit e : holding) later.add(new NoteEdit(n.log().get(next).t() - 1_000, e.cell(), e.mask() & ~n.cleared(e.cell())));
        List<Analyzed> moves = compare(n.log(), List.of(), later).moves();
        assertEquals(StrategyEnum.INTERSECTION_REMOVAL, moves.get(n.at()).check().unshown());
        assertEquals(CREDITED, moves.get(next).check());
    }

    @Test
    void nothingIsSaidOfTheNotesWhenThereAreNoneToTellBy() {
        Needing n = needing();
        long before = n.log().get(n.at()).t() - 1_000;
        // None sent, notes since cleared, and notes only in a cell the removal doesn't touch.
        int elsewhere = 0;
        while (n.board()[elsewhere / 9][elsewhere % 9] != 0 || n.cleared(elsewhere) != 0) elsewhere++;
        assertEquals(NOTHING, checkOf(n, List.of()));
        assertEquals(NOTHING, checkOf(n, n.notes((cell, mask) -> 0)));
        assertEquals(NOTHING, checkOf(n, List.of(new NoteEdit(before, elsewhere, 1 << hard.getSolution()[elsewhere / 9][elsewhere % 9]))));
        // Past the budget there's no telling either.
        for (Analyzed m : SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), PlayerLog.of(n.log()).withNotes(n.notes((cell, mask) -> mask)), Duration.ZERO).moves()) {
            assertEquals(NOTHING, m.check());
        }
    }

    @Test
    void whatAHintLedToIsntThePlayersToCheck() {
        Needing n = needing();
        long hint = n.log().get(n.at()).t() - 2_000;
        for (List<NoteEdit> notes : List.of(n.notes((cell, mask) -> mask), n.notes((cell, mask) -> mask & ~n.cleared(cell)))) {
            Analyzed helped = compare(n.log(), List.of(hint), notes).moves().get(n.at());
            assertEquals(1, helped.hintSteps());
            assertEquals(NOTHING, helped.check());
        }
    }

    @Test
    void aCandidateTheDigitsRuleOutAnywayIsNoSignOfAnElimination() {
        Needing n = needing();
        Candidate c = n.removed().getFirst();
        int cell = c.position().getRow() * 9 + c.position().getCol();
        List<NoteEdit> notes = n.notes((at, mask) -> mask & ~n.cleared(at)).stream().filter(e -> e.cell() == cell).toList();
        assertEquals(CREDITED, checkOf(n, notes));
        // Enough (wrong) copies of what it cleared in that cell's row, column or box: the notes would leave them out anyway.
        int[][] board = n.board();
        int target = n.log().get(n.at()).cell();
        List<Placement> log = new ArrayList<>(n.log().subList(0, n.at()));
        long t = log.getLast().t();
        int wrongs = 0;
        for (Candidate gone : n.removed()) {
            if (!gone.position().equals(c.position())) continue;
            for (int o = 0; o < 81; o++) {
                if (board[o / 9][o % 9] != 0 || o == cell || o == target || o % 9 != cell % 9 || hard.getSolution()[o / 9][o % 9] == gone.value()) continue;
                board[o / 9][o % 9] = gone.value();
                log.add(new Placement(t + ++wrongs, o, gone.value()));
            }
        }
        int have = 0;
        for (int r = 0; r < 9; r++) if (r != cell / 9 && board[r][cell % 9] == c.value()) have++;
        assertTrue(have >= RULES.getDigitFrequency(c.value()), "the column holds every copy now");
        log.add(n.log().get(n.at()));
        Analyzed digit = compare(log, List.of(), notes).moves().getLast();
        assertEquals(List.of(StrategyEnum.INTERSECTION_REMOVAL), digit.found(), "wrong digits don't change what it needed");
        assertEquals(NOTHING, digit.check());
    }

    @Test
    void aGuessInTheSameCellJustBeforeSaysTheDigitWasOneToo() {
        Needing n = needing();
        Placement right = n.log().get(n.at());
        int row = right.cell() / 9, col = right.cell() % 9;
        int mask = SolverSearchState.from(RULES, n.board()).candidateMask(row, col);
        int guess = 0, slip = 0;
        for (int d : RULES.getUniqueDigits()) {
            if (d == right.digit()) continue;
            if ((mask & (1 << d)) != 0) guess = d;
            else slip = d;
        }
        assertTrue(guess > 0 && slip > 0);
        // It needs no notes: the digits say it.
        assertEquals(guess, triedBefore(n, List.of(guess, 0)));
        assertEquals(guess, triedBefore(n, List.of(slip, guess)), "the last one written counts");
        // A digit the board ruled out is a slip, not a guess.
        assertEquals(0, triedBefore(n, List.of(slip, 0)));
        assertEquals(0, triedBefore(n, List.of()));
        // The right digit since, taken back and written again: not a guess either.
        assertEquals(0, triedBefore(n, List.of(guess, right.digit(), 0)));
    }

    /** What {@code tried} says of the digit that needed the removal, after {@code first} in its cell. */
    private static int triedBefore(Needing n, List<Integer> first) {
        List<Placement> log = new ArrayList<>(n.log().subList(0, n.at()));
        Placement right = n.log().get(n.at());
        long t = log.getLast().t();
        for (int digit : first) log.add(new Placement(t += 1_000, right.cell(), digit));
        log.add(right);
        return compare(log, List.of(), List.of()).moves().getLast().check().tried();
    }

    @Test
    void aTipMovesOnPastAnEliminationTheNotesShow() {
        // The solver's digits every 5 seconds, with a minute's think at its first elimination.
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps();
        int first = 0;
        while (steps.get(first).isPlacement()) first++;
        List<Placement> log = new ArrayList<>();
        long t = 0, stuckAt = 0;
        for (int i = 0; i < steps.size(); i++) {
            if (!steps.get(i).isPlacement()) continue;
            t += stuckAt == 0 && i > first ? 60_000 : 5_000;
            if (stuckAt == 0 && i > first) stuckAt = t;
            Explanation e = steps.get(i).explanation();
            log.add(new Placement(t, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        Tip plain = compare(log, List.of(), List.of()).tips().getFirst();
        assertEquals(steps.get(first).strategy(), plain.strategy());
        assertEquals(0, plain.skipped());

        // Notes that show it: in the board already when they still have the cell's digit; when they
        // leave that out too they're ignored for the board, but the elimination is one they had made.
        List<Candidate> removed = plain.explanation().eliminations();
        for (boolean slip : new boolean[]{false, true}) {
            List<NoteEdit> notes = new ArrayList<>();
            for (int cell : removed.stream().map(c -> c.position().getRow() * 9 + c.position().getCol()).distinct().toList()) {
                int mask = 0;
                for (int d : RULES.getUniqueDigits()) mask |= 1 << d;
                for (Candidate c : removed) if (c.position().getRow() * 9 + c.position().getCol() == cell) mask &= ~(1 << c.value());
                if (slip) mask &= ~(1 << hard.getSolution()[cell / 9][cell % 9]);
                notes.add(new NoteEdit(stuckAt - 1_000, cell, mask));
            }
            Tip tip = compare(log, List.of(), notes).tips().getFirst();
            assertEquals(plain.move(), tip.move());
            assertEquals(plain.then().getFirst().explanation(), tip.explanation());
            assertEquals(slip ? 1 : 0, tip.skipped());
        }
    }

    private static int firstEmpty(int[][] grid) {
        for (int i = 0; i < 81; i++) if (grid[i / 9][i % 9] == 0) return i;
        throw new AssertionError("no empty cell");
    }
}
