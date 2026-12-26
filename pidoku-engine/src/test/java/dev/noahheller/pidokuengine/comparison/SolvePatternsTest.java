package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Context;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Group;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Moment;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Solve;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Technique;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough.WalkStep;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome.HELD_UP;
import static dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome.OWN;
import static dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome.UNSURE;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.HIDDEN_PAIR;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.HIDDEN_SINGLE_BOX;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.INTERSECTION_REMOVAL;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.NAKED_PAIR;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.NAKED_SINGLE;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.TWIN_SPLIT;
import static dev.noahheller.pidokuengine.strategy.StrategyEnum.X_WING;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SolvePatternsTest {

    private static final Group HARD = new Group("HARD", false);
    private static final Group HARD_WITH_NOTES = new Group("HARD", true);

    /** Reading one solve's moments from its comparison, on comparisons made by hand. */
    @Nested
    class Moments {

        /** What counts as stuck in these solves; "held up" is {@link SolvePatterns#HELD_UP_FACTOR} times it. */
        private static final long STUCK_AT = 30_000;
        private static final long CLEARLY = SolvePatterns.HELD_UP_FACTOR * STUCK_AT;

        private final List<Analyzed> moves = new ArrayList<>();
        private final List<Placement> log = new ArrayList<>();
        private final List<Stuck> stuck = new ArrayList<>();
        private boolean withinBudget = true;

        private Placement place(int cell, int digit) {
            Placement p = new Placement((moves.size() + 1) * 100_000L, cell, digit);
            log.add(p);
            return p;
        }

        private void single(int cell) {
            moves.add(new Analyzed(place(cell, 3), true, HIDDEN_SINGLE_BOX, true, 5_000, HIDDEN_SINGLE_BOX, List.of(), List.of(), 0,
                    new Context(HIDDEN_SINGLE_BOX, cell, 3, 4), true));
        }

        /** A digit that needed eliminations, on a board whose easiest way on was {@code easiest}. */
        private void needed(int cell, StrategyEnum easiest, int hintSteps, StrategyEnum... found) {
            StrategyEnum hardest = Collections.max(List.of(found));
            moves.add(new Analyzed(place(cell, 4), true, hardest, false, 5_000, NAKED_SINGLE, List.of(found),
                    Collections.nCopies(found.length, List.of()), hintSteps, new Context(easiest, -1, 0, 0), false));
        }

        private void wrong(int cell) {
            moves.add(new Analyzed(place(cell, 9), false, NAKED_PAIR, false, 5_000, null, List.of(), List.of(), 0,
                    new Context(NAKED_PAIR, -1, 0, 0), false));
        }

        private void erase(int cell) {
            moves.add(Analyzed.unjudged(place(cell, 0), false, false, 1_000, 0));
        }

        /** The last move was a stuck moment. */
        private void stuck(Unstuck how, long thinkMs, int digits) {
            stuck.add(new Stuck(moves.size() - 1, thinkMs, how, NAKED_PAIR, true, digits));
        }

        private List<Moment> read() {
            return Solve.of(HARD, log, new SolveComparison(moves, withinBudget, List.of(), stuck, List.of(), STUCK_AT)).moments();
        }

        private void assertMoments(Moment... expected) {
            assertEquals(List.of(expected), read());
        }

        @Test
        void aDigitThatNeededOneTechniqueIsAMomentOfIt() {
            single(0);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            single(2);
            assertMoments(new Moment(NAKED_PAIR, OWN));
        }

        @Test
        void twoOfTheSameForOneDigitAreOneMoment() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, OWN));
        }

        @Test
        void aDigitThatNeededTwoTechniquesIsEvidenceOfNeither() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR, X_WING);
            stuck(Unstuck.FOUND, 300_000, 1);
            needed(2, NAKED_PAIR, 0, NAKED_PAIR, X_WING);
            assertMoments();
        }

        @Test
        void whenTheWayOnWasSomethingElseItIsEvidenceOfNeither() {
            // The stall was at a board with a naked pair to find; the digit written needed an X-Wing.
            needed(1, NAKED_PAIR, 0, X_WING);
            stuck(Unstuck.FOUND, 300_000, 1);
            needed(2, NAKED_PAIR, 0, X_WING);
            assertMoments();
        }

        @Test
        void withASingleOpenNothingNeededATechnique() {
            moves.add(new Analyzed(place(1, 4), true, NAKED_PAIR, false, 90_000, NAKED_SINGLE, List.of(NAKED_PAIR), List.of(List.of()), 0,
                    new Context(HIDDEN_SINGLE_BOX, 7, 3, 1), false));
            stuck(Unstuck.FOUND, 90_000, 1);
            assertMoments();
        }

        @Test
        void twinSplitsArentPatterns() {
            // One placed right away, and an elimination whose digit a twin split then placed.
            moves.add(new Analyzed(place(1, 5), true, TWIN_SPLIT, true, 5_000, TWIN_SPLIT, List.of(), List.of(), 0,
                    new Context(TWIN_SPLIT, 1, 5, 1), true));
            moves.add(new Analyzed(place(2, 5), true, INTERSECTION_REMOVAL, false, 5_000, TWIN_SPLIT, List.of(INTERSECTION_REMOVAL), List.of(List.of()), 0,
                    new Context(INTERSECTION_REMOVAL, -1, 0, 0), false));
            assertMoments();
        }

        @Test
        void onlyAThinkWellPastStuckHoldsThePlayerUp() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, CLEARLY, 1);
            needed(2, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, CLEARLY - 1, 1);
            assertMoments(new Moment(NAKED_PAIR, HELD_UP), new Moment(NAKED_PAIR, UNSURE));
        }

        @Test
        void aHintAlwaysDoes() {
            needed(1, NAKED_PAIR, 2, NAKED_PAIR);
            stuck(Unstuck.HINT, 4_000, 1);
            assertMoments(new Moment(NAKED_PAIR, HELD_UP));
        }

        @Test
        void whatThePlayerSaidTheyWerentStuckAtDoesnt() {
            // The comparison already left it out of the stuck moments: a slow think counts as their own.
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, OWN));
        }

        @Test
        void aHintTheyWerentStuckAtIsNeither() {
            needed(1, NAKED_PAIR, 1, NAKED_PAIR);
            assertMoments();
        }

        @Test
        void aGuessThenTheRightDigitInTheSameCellIsOneMoment() {
            single(0);
            wrong(1);
            stuck(Unstuck.GUESS, CLEARLY, 1);
            erase(1);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, HELD_UP));
        }

        @Test
        void aClearStallCountsHoweverTheRestOfTheMomentWent() {
            // Five minutes, a wrong digit, then a shorter think before the right one.
            wrong(1);
            stuck(Unstuck.GUESS, 5 * CLEARLY, 1);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, STUCK_AT, 1);
            // The second wrong digit took the long think, not the first.
            wrong(2);
            stuck(Unstuck.GUESS, STUCK_AT, 1);
            wrong(2);
            stuck(Unstuck.GUESS, CLEARLY, 1);
            needed(2, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, HELD_UP), new Moment(NAKED_PAIR, HELD_UP));
        }

        @Test
        void aGuessAfterAShorterThinkIsNeither() {
            wrong(1);
            stuck(Unstuck.GUESS, CLEARLY - 1, 1);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, UNSURE));
        }

        @Test
        void aGuessInAnotherCellIsLeftOutWithTheDigitAfterIt() {
            wrong(5);
            stuck(Unstuck.GUESS, CLEARLY, 1);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            needed(2, INTERSECTION_REMOVAL, 0, INTERSECTION_REMOVAL);
            assertMoments(new Moment(INTERSECTION_REMOVAL, OWN));
        }

        @Test
        void aGuessWithAnotherCellTouchedSinceIsLeftOut() {
            wrong(1);
            stuck(Unstuck.GUESS, CLEARLY, 1);
            wrong(5);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments();
        }

        @Test
        void aQuickWrongDigitOrAnEraseOnTheWayIsNotGettingPastItAlone() {
            wrong(1);
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            erase(0);
            needed(2, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments(new Moment(NAKED_PAIR, UNSURE), new Moment(NAKED_PAIR, UNSURE));
        }

        @Test
        void aFindSharesItsThinkAmongItsDigits() {
            // Three digits from one naked pair: a minute and a half is 30 s each, stuck but not clearly.
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, 3 * CLEARLY - 3, 3);
            single(2);
            single(3);
            assertMoments(new Moment(NAKED_PAIR, UNSURE));
        }

        @Test
        void aFindThatNeededTwoThingsIsEvidenceOfNeither() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, 300_000, 2);
            needed(2, INTERSECTION_REMOVAL, 0, INTERSECTION_REMOVAL);
            assertMoments();
        }

        @Test
        void aDigitFoundWithASingleAfterALongThinkIsLeftOut() {
            // The think came before both, so the second wasn't quick.
            single(1);
            stuck(Unstuck.FOUND, 300_000, 2);
            needed(2, NAKED_PAIR, 0, NAKED_PAIR);
            assertMoments();
        }

        @Test
        void nothingAfterTheClockResumedIsJudged() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            log.add(Placement.resumed(150_000));
            needed(2, NAKED_PAIR, 0, NAKED_PAIR);
            stuck(Unstuck.FOUND, 300_000, 1);
            assertMoments(new Moment(NAKED_PAIR, OWN));
        }

        @Test
        void outOfTimeTheLastDigitWorkedOutIsLeftOut() {
            needed(1, NAKED_PAIR, 0, NAKED_PAIR);
            needed(2, INTERSECTION_REMOVAL, 0, INTERSECTION_REMOVAL);
            single(3);
            moves.add(Analyzed.unjudged(place(4, 4), true, false, 5_000, 0));
            withinBudget = false;
            assertMoments(new Moment(NAKED_PAIR, OWN));
        }

        @Test
        void outOfTimeRightAwayThereIsNothing() {
            moves.add(Analyzed.unjudged(place(4, 4), true, false, 5_000, 0));
            withinBudget = false;
            assertMoments();
        }
    }

    /** The same on a real puzzle, through the real comparison. */
    @Test
    void readsARealSolve() {
        PidokuRules rules = rules();
        // Seed 11 needs a naked pair twice.
        PidokuPuzzle puzzle = PidokuBuilder.standard(rules).generate(DifficultyProfile.hard(), 11);
        assertNotNull(puzzle);
        List<WalkStep> steps = SolveWalkthrough.of(rules, puzzle.getPuzzle()).steps();
        List<Moment> quick = read(rules, puzzle, steps, 10_000, List.of());
        assertEquals(List.of(m(NAKED_PAIR, OWN), m(NAKED_PAIR, OWN)), quick);

        // Four minutes before each digit the solver needed an elimination for, and the player's word on one.
        List<Moment> slow = read(rules, puzzle, steps, 240_000, List.of());
        assertEquals(quick.stream().map(Moment::technique).toList(), slow.stream().map(Moment::technique).toList());
        assertTrue(slow.stream().allMatch(m -> m.outcome() == HELD_UP), slow.toString());
        List<Placement> log = log(steps, 240_000);
        List<Moment> corrected = read(rules, puzzle, steps, 240_000, log.stream().map(Placement::t).toList());
        assertTrue(corrected.stream().allMatch(m -> m.outcome() == OWN), corrected.toString());
    }

    /** The solver's digits, ten seconds apart, or {@code hardMs} after an elimination. */
    private static List<Placement> log(List<WalkStep> steps, long hardMs) {
        List<Placement> log = new ArrayList<>();
        long t = 0;
        boolean eliminated = false;
        for (WalkStep step : steps) {
            if (!step.isPlacement()) {
                eliminated = true;
                continue;
            }
            t += eliminated ? hardMs : 10_000;
            eliminated = false;
            Explanation e = step.explanation();
            log.add(new Placement(t, e.cell().getRow() * 9 + e.cell().getCol(), e.digit()));
        }
        return log;
    }

    private static List<Moment> read(PidokuRules rules, PidokuPuzzle puzzle, List<WalkStep> steps, long hardMs, List<Long> notStuck) {
        List<Placement> log = log(steps, hardMs);
        SolveComparison comparison = SolveComparison.of(rules, puzzle.getPuzzle(), puzzle.getSolution(), log, List.of(), List.of(), List.of(),
                notStuck, Duration.ofSeconds(5));
        return Solve.of(HARD, log, comparison).moments();
    }

    // --- Across solves ---

    private static Solve solve(Group group, Moment... moments) {
        return new Solve(group, List.of(moments));
    }

    private static Moment m(StrategyEnum technique, Outcome outcome) {
        return new Moment(technique, outcome);
    }

    /** Newest first: a solve for each of {@code technique}'s outcomes, each with one intersection removal got past alone (or not, for the first {@code othersHeldUp}). */
    private static List<Solve> against(StrategyEnum technique, StrategyEnum other, int othersHeldUp, Outcome... outcomes) {
        List<Solve> solves = new ArrayList<>();
        for (int i = 0; i < outcomes.length; i++) {
            solves.add(solve(HARD, m(other, i < othersHeldUp ? HELD_UP : OWN), m(technique, outcomes[i])));
        }
        return solves;
    }

    private static List<StrategyEnum> names(List<Technique> techniques) {
        return techniques.stream().map(Technique::strategy).toList();
    }

    @Test
    void whatHoldsThePlayerUpIsShownWithItsCountsAndExamples() {
        List<Solve> solves = against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, OWN, HELD_UP, HELD_UP, HELD_UP, HELD_UP, UNSURE, HELD_UP);
        solves.add(solve(HARD, m(INTERSECTION_REMOVAL, OWN)));
        solves.add(solve(HARD));
        SolvePatterns p = SolvePatterns.of(solves);

        assertTrue(p.enough());
        assertEquals(List.of(INTERSECTION_REMOVAL), names(p.wins()), "never held up by these");
        assertEquals(1, p.heldUpBy().size());
        Technique pairs = p.heldUpBy().getFirst();
        assertEquals(new Technique(NAKED_PAIR, 7, 5, 1, 7, 0.0, List.of(1, 2)), pairs);
        assertNull(p.wins().getFirst().elsewhere());
        assertEquals(List.of(), p.wins().getFirst().examples());
    }

    @Test
    void noSolvesIsNotEnough() {
        assertEquals(new SolvePatterns(false, List.of(), List.of()), SolvePatterns.of(List.of()));
        assertFalse(SolvePatterns.of(List.of(solve(HARD))).enough());
    }

    @Test
    void underFiveTimesNothingIsSaid() {
        SolvePatterns four = SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, HELD_UP, HELD_UP, HELD_UP, HELD_UP));
        assertFalse(four.enough());
        assertEquals(List.of(), four.wins());
        assertEquals(List.of(), four.heldUpBy());

        SolvePatterns five = SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP));
        assertTrue(five.enough());
        assertEquals(List.of(NAKED_PAIR), names(five.heldUpBy()));
        assertEquals(List.of(INTERSECTION_REMOVAL), names(five.wins()));
    }

    @Test
    void underThreePuzzlesNothingIsSaid() {
        Moment pair = m(NAKED_PAIR, OWN);
        assertFalse(SolvePatterns.of(List.of(solve(HARD, pair, pair, pair), solve(HARD, pair, pair, pair))).enough());
        SolvePatterns three = SolvePatterns.of(List.of(solve(HARD, pair, pair), solve(HARD, pair, pair), solve(HARD, pair)));
        assertEquals(List.of(NAKED_PAIR), names(three.wins()));
        assertEquals(3, three.wins().getFirst().puzzles());
    }

    @Test
    void oneBadDayIsntAPattern() {
        // Held up 7 of 9 times, in four puzzles, but all of it in two of them.
        Moment held = m(NAKED_PAIR, HELD_UP), own = m(NAKED_PAIR, OWN);
        List<Solve> solves = new ArrayList<>(List.of(solve(HARD, held, held, held, held), solve(HARD, held, held, held), solve(HARD, own), solve(HARD, own)));
        for (int i = 0; i < 10; i++) solves.add(solve(HARD, m(INTERSECTION_REMOVAL, OWN)));
        assertEquals(List.of(), SolvePatterns.of(solves).heldUpBy());
        // Spread over three, it is one.
        solves.set(0, solve(HARD, held, held, held));
        solves.set(2, solve(HARD, held, own));
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(solves).heldUpBy()));
    }

    @Test
    void halfTheTimeIsntMostOfTheTime() {
        List<Solve> half = against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, HELD_UP, OWN, HELD_UP, OWN, HELD_UP, OWN, HELD_UP, OWN, HELD_UP, OWN, HELD_UP, OWN);
        assertEquals(List.of(), SolvePatterns.of(half).heldUpBy());
        assertTrue(SolvePatterns.of(half).enough(), "enough to say nothing stands out");
        half.add(solve(HARD, m(NAKED_PAIR, HELD_UP)));
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(half).heldUpBy()));
    }

    @Test
    void aThinkThatIsntClearlyALongOneCountsAgainstNothing() {
        // Held up 3 of 6: unsure ones came up, so they aren't dropped to make it 3 of 3, and they're no win either.
        SolvePatterns p = SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, HELD_UP, UNSURE, HELD_UP, UNSURE, HELD_UP, UNSURE));
        assertEquals(List.of(), p.heldUpBy());
        assertEquals(List.of(INTERSECTION_REMOVAL), names(p.wins()));
    }

    @Test
    void gotPastTheLastThreeTimesItIsntShown() {
        Outcome[] record = {OWN, OWN, UNSURE, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP};
        assertEquals(List.of(), SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, record)).heldUpBy());
        record[2] = HELD_UP;
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, record)).heldUpBy()));
    }

    @Test
    void theLastThreeAreTheLatestInASolveToo() {
        // The newest solve began with a stall and then went well three times.
        Moment held = m(NAKED_PAIR, HELD_UP), own = m(NAKED_PAIR, OWN);
        List<Solve> solves = new ArrayList<>(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP, HELD_UP));
        for (int i = 0; i < 4; i++) solves.add(solve(HARD, m(INTERSECTION_REMOVAL, OWN)));
        solves.addFirst(solve(HARD, held, own, own, own));
        assertEquals(List.of(), SolvePatterns.of(solves).heldUpBy());
        solves.set(0, solve(HARD, own, own, own, held));
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(solves).heldUpBy()));
    }

    @Test
    void someoneSlowAtEverythingHasNoPattern() {
        Outcome[] all = Collections.nCopies(12, HELD_UP).toArray(Outcome[]::new);
        SolvePatterns p = SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 12, all));
        assertTrue(p.enough());
        assertEquals(List.of(), p.heldUpBy());
        assertEquals(List.of(), p.wins());
    }

    @Test
    void aWinIsFourInFive() {
        SolvePatterns p = SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, OWN, HELD_UP, OWN, OWN, OWN));
        assertEquals(new Technique(NAKED_PAIR, 5, 1, 4, 5, null, List.of()), p.wins().getFirst());
        assertEquals(List.of(INTERSECTION_REMOVAL), names(SolvePatterns.of(against(NAKED_PAIR, INTERSECTION_REMOVAL, 0, OWN, HELD_UP, OWN, OWN, UNSURE)).wins()));
    }

    @Test
    void withNothingToCompareItWithNothingIsSaid() {
        List<Solve> alone = new ArrayList<>();
        for (int i = 0; i < 9; i++) alone.add(solve(HARD, m(NAKED_PAIR, HELD_UP)));
        assertFalse(SolvePatterns.of(alone).enough(), "stalled at all of them, but at everything? No telling");
        for (int i = 0; i < 4; i++) alone.add(solve(HARD, m(INTERSECTION_REMOVAL, OWN)));
        assertFalse(SolvePatterns.of(alone).enough(), "four others are too few");
        alone.add(solve(HARD, m(HIDDEN_PAIR, OWN)));
        SolvePatterns p = SolvePatterns.of(alone);
        assertTrue(p.enough());
        assertEquals(List.of(NAKED_PAIR), names(p.heldUpBy()));
    }

    @Test
    void onlyTheSameDifficultyAndNotesAreCompared() {
        List<Solve> solves = new ArrayList<>();
        for (int i = 0; i < 9; i++) solves.add(solve(HARD_WITH_NOTES, m(NAKED_PAIR, HELD_UP)));
        // Plenty that went well: on another difficulty, and without notes.
        for (int i = 0; i < 9; i++) solves.add(solve(new Group("EXPERT", true), m(INTERSECTION_REMOVAL, OWN)));
        for (int i = 0; i < 9; i++) solves.add(solve(HARD, m(INTERSECTION_REMOVAL, OWN)));
        assertEquals(List.of(), SolvePatterns.of(solves).heldUpBy());
        // Hard puzzles with notes hold them up whatever they need: still nothing.
        for (int i = 0; i < 9; i++) solves.add(solve(HARD_WITH_NOTES, m(INTERSECTION_REMOVAL, HELD_UP)));
        assertEquals(List.of(), SolvePatterns.of(solves).heldUpBy());
    }

    @Test
    void groupsAddUpEachAgainstItsOwn() {
        // Three times with notes and three without: neither is enough alone, and each has others to go by.
        List<Solve> solves = new ArrayList<>();
        for (Group group : List.of(HARD, HARD_WITH_NOTES)) {
            for (int i = 0; i < 3; i++) solves.add(solve(group, m(NAKED_PAIR, HELD_UP), m(INTERSECTION_REMOVAL, i == 0 ? HELD_UP : OWN), m(HIDDEN_PAIR, OWN)));
        }
        Technique pairs = SolvePatterns.of(solves).heldUpBy().getFirst();
        assertEquals(6, pairs.heldUp());
        assertEquals(1 / 6.0, pairs.elsewhere(), 1e-9);
    }

    @Test
    void aHardTechniqueIsntComparedWithEasierOnes() {
        // X-Wings stop them every time and naked pairs never do: that's X-Wings being hard.
        Outcome[] all = Collections.nCopies(20, HELD_UP).toArray(Outcome[]::new);
        SolvePatterns p = SolvePatterns.of(against(X_WING, NAKED_PAIR, 0, all));
        assertEquals(List.of(), p.heldUpBy());
        assertEquals(List.of(NAKED_PAIR), names(p.wins()));
        // The other way around, it can't be how hard they are.
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(against(NAKED_PAIR, X_WING, 0, all)).heldUpBy()));
    }

    @Test
    void theMarginIsTwentyPoints() {
        // Enough of each that neither is chance: 70% against 50% and 51%.
        assertEquals(List.of(NAKED_PAIR), names(SolvePatterns.of(many(300, 210, 150)).heldUpBy()));
        assertEquals(List.of(), SolvePatterns.of(many(300, 210, 153)).heldUpBy());
    }

    @Test
    void whatChanceExplainsIsntShown() {
        // 4 of 5 against 2 of 5: twice the margin, and still what luck does all the time.
        List<Solve> luck = against(NAKED_PAIR, INTERSECTION_REMOVAL, 2, HELD_UP, OWN, HELD_UP, HELD_UP, HELD_UP);
        assertEquals(List.of(), SolvePatterns.of(luck).heldUpBy());
        // Exactly: of 10 moments with 6 stalls, 5 picked at random hold 4 or more in 66 of 252 ways.
        assertEquals(66 / 252.0, comparison(5, 4, 5, 2).chance(), 1e-9);
        assertEquals(1, comparison(5, 0, 5, 2).chance(), 1e-9);
    }

    /** {@code n} solves, each with a naked pair and an intersection removal, holding the player up this many times (the latest ones). */
    private static List<Solve> many(int n, int pairs, int removals) {
        List<Solve> solves = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            solves.add(solve(HARD, m(NAKED_PAIR, i < pairs ? HELD_UP : OWN), m(INTERSECTION_REMOVAL, i < removals ? HELD_UP : OWN)));
        }
        return solves;
    }

    private static SolvePatterns.Comparison comparison(int times, int heldUp, int others, int othersHeldUp) {
        return SolvePatterns.Comparison.of(List.of(new SolvePatterns.Side(times, heldUp, others, othersHeldUp)));
    }
}
