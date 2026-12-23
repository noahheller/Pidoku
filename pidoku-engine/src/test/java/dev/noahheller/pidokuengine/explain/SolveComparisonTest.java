package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.DifficultyProfile;
import dev.noahheller.pidokuengine.PidokuBuilder;
import dev.noahheller.pidokuengine.PidokuPuzzle;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.SolveComparison.Analysed;
import dev.noahheller.pidokuengine.explain.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.explain.SolveComparison.NotesPass;
import dev.noahheller.pidokuengine.explain.SolveComparison.Placement;
import dev.noahheller.pidokuengine.explain.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.explain.SolveComparison.Unstuck;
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
import java.util.Set;
import java.util.stream.Collectors;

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
    void followingTheSolverCountsEachTechniqueAsTheSolverDoesLessWhatNoDigitNeeded() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, placing), BUDGET);

        // One single per digit, and each elimination credited once, to the first digit that needed
        // it, so the digits after it are the singles they are.
        Map<StrategyEnum, Integer> yours = new EnumMap<>(StrategyEnum.class);
        int singles = 0;
        for (Analysed move : comparison.moves()) {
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, placing), BUDGET);

        List<StrategyEnum> credited = comparison.moves().stream().flatMap(m -> m.found().stream()).toList();
        assertEquals(List.of(StrategyEnum.INTERSECTION_REMOVAL), credited);
    }

    @Test
    void eachDigitSaysWhatTheBoardOfferedJustBeforeIt() {
        List<WalkStep> placing = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, placing), BUDGET);

        boolean pastElimination = false;
        for (Analysed move : comparison.moves()) {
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
        SolveComparison byRows = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), rows, BUDGET);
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
        Analysed without = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET).moves().getLast();
        assertFalse(without.direct(), "on the digits alone it needs the elimination");
        assertFalse(without.found().isEmpty());

        // With notes that already show the solver's candidates then (the eliminations made), it's a
        // single on the board they had, and the elimination is still credited for their notes to back up.
        int[] candidates = steps.get(digitAfter).notes();
        assertNotNull(candidates);
        List<SolveComparison.NoteEdit> notes = new ArrayList<>();
        long noteAt = log.getLast().t() - 1_000;
        for (int cell = 0; cell < 81; cell++) if (candidates[cell] != 0) notes.add(new SolveComparison.NoteEdit(noteAt, cell, candidates[cell]));
        Analysed with = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, List.of(), notes, BUDGET).moves().getLast();
        assertTrue(with.direct());
        assertTrue(with.before().options() > 0);
        assertEquals(without.found(), with.found());
        assertEquals(without.technique(), with.technique());

        // Notes that leave out a cell's own digit are a slip of the player's, not a deduction: ignored.
        Placement last = log.getLast();
        int cell = last.cell();
        List<SolveComparison.NoteEdit> wrong = List.of(new SolveComparison.NoteEdit(noteAt, cell, (1 << 9) | (1 << 6) & ~(1 << last.digit())));
        Analysed ignored = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, List.of(), wrong, BUDGET).moves().getLast();
        assertFalse(ignored.direct());
    }

    @Test
    void aTipCarriesItsBoardAndEveryMoveThatFindsIt() {
        SolveWalkthrough walk = SolveWalkthrough.of(RULES, hard.getPuzzle());
        List<WalkStep> placing = walk.steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = new ArrayList<>(solversRoute(hard, placing));
        // A minute before the tenth digit.
        for (int i = 9; i < log.size(); i++) log.set(i, new Placement(log.get(i).t() + 60_000, log.get(i).cell(), log.get(i).digit()));
        Tip tip = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET).tips().getFirst();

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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, placing), BUDGET);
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET);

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
        assertTrue(SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), solversRoute(hard, steps), BUDGET).tips().isEmpty());
    }

    @Test
    void hintStepsGoToTheNextRightDigitAndAreNeverTipped() {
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
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, hints, BUDGET);

        assertEquals(0, comparison.moves().get(1).hintSteps());
        assertEquals(3, comparison.moves().get(2).hintSteps());
        assertFalse(comparison.moves().get(4).correct());
        assertEquals(0, comparison.moves().get(4).hintSteps(), "a wrong digit doesn't use up the hint");
        assertEquals(1, comparison.moves().get(5).hintSteps());
        // The minute went into a hinted digit: not the player's own think, so no tip.
        assertTrue(comparison.tips().isEmpty());
        // Without the hints, the same minute is tipped.
        assertEquals(2, SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, BUDGET).tips().getFirst().move());
        // Both hinted digits are places the player got stuck, the minute first; the quick wrong digit isn't.
        assertEquals(List.of(2, 5), comparison.stuck().stream().map(Stuck::move).toList());
        assertTrue(comparison.stuck().stream().allMatch(st -> st.unstuck() == Unstuck.HINT));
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
                    List.of(new Placement(60_000, cell, wrong), new Placement(72_000, cell, right)), BUDGET);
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
        SolveComparison three = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), withAFind(route, 5, 45_000, 3), BUDGET);
        assertEquals(30_000, three.stuckAtMs());
        // For a slower player it's twice their usual: 20 seconds a digit here.
        List<Placement> slower = withAFind(route, 5, 45_000, 1).stream().map(p -> new Placement(p.t() * 2, p.cell(), p.digit())).toList();
        assertEquals(40_000, SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), slower, BUDGET).stuckAtMs());
        assertTrue(three.stuck().isEmpty());
        assertTrue(three.tips().isEmpty());
        // The same 45 seconds before a single digit is.
        SolveComparison one = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), withAFind(route, 5, 45_000, 1), BUDGET);
        assertEquals(List.of(5), one.stuck().stream().map(Stuck::move).toList());
        // And 90 seconds before three is too, as one moment of three digits, with its tip.
        SolveComparison slow = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), withAFind(route, 5, 90_000, 3), BUDGET);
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
        SolveComparison withNotes = SolveComparison.of(RULES, givens, hard.getSolution(), route, List.of(), notes, BUDGET);
        assertEquals(List.of(new NotesPass(0, 5_000, 235_000)), withNotes.notesPasses());
        assertTrue(withNotes.stuck().isEmpty(), "ten seconds of thinking once the notes were in");
        assertTrue(withNotes.tips().isEmpty());
        // Without the notes, the four minutes look like being stuck.
        SolveComparison without = SolveComparison.of(RULES, givens, hard.getSolution(), route, BUDGET);
        assertTrue(without.notesPasses().isEmpty());
        assertEquals(240_000, without.stuck().getFirst().thinkMs());
        // A few notes here and there are part of thinking, not a pass.
        SolveComparison few = SolveComparison.of(RULES, givens, hard.getSolution(), route, List.of(), notes.subList(0, 3), BUDGET);
        assertTrue(few.notesPasses().isEmpty());
        assertEquals(1, few.stuck().size());
    }

    @Test
    void theirWordWinsWhenThePlayerSaysTheyWerentStuck() {
        List<WalkStep> steps = SolveWalkthrough.of(RULES, hard.getPuzzle()).steps().stream().filter(WalkStep::isPlacement).toList();
        List<Placement> log = withAFind(solversRoute(hard, steps), 5, 90_000, 1);
        SolveComparison comparison = SolveComparison.of(RULES, hard.getPuzzle(), hard.getSolution(), log, List.of(), List.of(),
                List.of(log.get(5).t()), BUDGET);
        assertTrue(comparison.stuck().isEmpty());
        assertTrue(comparison.tips().isEmpty());
    }

    private static int firstEmpty(int[][] grid) {
        for (int i = 0; i < 81; i++) if (grid[i / 9][i % 9] == 0) return i;
        throw new AssertionError("no empty cell");
    }
}
