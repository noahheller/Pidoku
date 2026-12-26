package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.practice.DrillGrader.Place;
import dev.noahheller.pidokuengine.practice.DrillGrader.Remove;
import dev.noahheller.pidokuengine.practice.DrillGrader.Verdict;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DrillExtractorTest {

    private static final PidokuRules RULES = rules();

    /** A drill with the puzzle it came from. */
    private record Case(PidokuPuzzle puzzle, Drill drill) {
    }

    private static final List<Case> CASES = new ArrayList<>();

    @BeforeAll
    static void generate() {
        PidokuBuilder builder = PidokuBuilder.standard(RULES);
        for (DifficultyProfile profile : List.of(DifficultyProfile.medium(), DifficultyProfile.hard())) {
            for (long seed = 1; seed <= 3; seed++) {
                PidokuPuzzle puzzle = builder.generate(profile, seed);
                assertNotNull(puzzle, profile + " seed " + seed);
                for (Drill drill : DrillExtractor.extract(RULES, puzzle.getPuzzle())) CASES.add(new Case(puzzle, drill));
            }
        }
        assertFalse(CASES.isEmpty());
    }

    @Test
    void everyDrillNeedsItsTechnique() {
        for (Case c : CASES) {
            // Rebuilt from what's stored (digits and notes), the board still needs the drill's technique.
            assertEquals(c.drill().strategy(), HumanPidokuSolver.nextMove(state(c.drill())).orElseThrow().strategy());
            assertTrue(c.drill().empty() >= DrillExtractor.MIN_EMPTY);
        }
    }

    @Test
    void singlesAreFoundFromTheDigitsAloneAndTheRestOnTheSolversNotes() {
        boolean singles = false, eliminations = false;
        for (Case c : CASES) {
            SolverSearchState digitsOnly = SolverSearchState.from(RULES, c.drill().board());
            if (c.drill().strategy().placesDigits()) {
                // No notes needed: the digits alone leave these candidates, and this single.
                singles = true;
                assertArrayEquals(SearchUtils.notesOf(digitsOnly), c.drill().notes());
                assertEquals(c.drill().strategy(), HumanPidokuSolver.nextMove(digitsOnly).orElseThrow().strategy());
            } else {
                eliminations = true;
            }
        }
        assertTrue(singles && eliminations);
        // Some elimination drills need the solver's notes: from the digits alone there'd be an easier move.
        assertTrue(CASES.stream().filter(c -> !c.drill().strategy().placesDigits()).anyMatch(c ->
                HumanPidokuSolver.nextMove(SolverSearchState.from(RULES, c.drill().board())).orElseThrow().strategy() != c.drill().strategy()));
    }

    @Test
    void eachBoardIsPartOfItsPuzzlesSolveAndAppearsOnce() {
        // Notes never rule out a cell's answer, and boards differ in digits or notes.
        Set<String> boards = new HashSet<>();
        for (Case c : CASES) {
            int[][] board = c.drill().board();
            int[][] givens = c.puzzle().getPuzzle();
            int[][] solution = c.puzzle().getSolution();
            int empty = 0;
            for (int r = 0; r < RULES.getSize(); r++) {
                for (int col = 0; col < RULES.getSize(); col++) {
                    if (givens[r][col] != PidokuRules.EMPTY) assertEquals(givens[r][col], board[r][col]);
                    if (board[r][col] == PidokuRules.EMPTY) empty++;
                    else assertEquals(solution[r][col], board[r][col]);
                }
            }
            assertEquals(c.drill().empty(), empty);
            SolverSearchState state = state(c.drill());
            for (int i = 0; i < RULES.getSize() * RULES.getSize(); i++) {
                int r = i / RULES.getSize(), col = i % RULES.getSize();
                if (board[r][col] == PidokuRules.EMPTY) assertTrue(SearchUtils.isCandidate(state, r, col, solution[r][col]));
            }
            assertTrue(boards.add(Arrays.deepToString(board) + Arrays.toString(c.drill().notes())), "Board seen twice");
        }
    }

    @Test
    void theHardPuzzlesGiveEliminationDrills() {
        assertTrue(CASES.stream().anyMatch(c -> !c.drill().strategy().placesDigits()));
    }

    @Test
    void notesSurviveTheRoundTrip() {
        for (Case c : CASES) {
            assertArrayEquals(c.drill().notes(), SearchUtils.notesOf(state(c.drill())));
        }
        assertThrows(IllegalArgumentException.class, () -> Drill.state(RULES, CASES.getFirst().drill().board(), new int[3]));
    }

    @Test
    void theModelMoveIsCorrect() {
        for (Case c : CASES) {
            SolverSearchState state = state(c.drill());
            Move model = DrillGrader.modelMove(state, c.drill().strategy()).orElseThrow();
            DrillGrader.Answer answer = model.isPlacement()
                    ? new Place(model.getPosition(), model.getValue())
                    : new Remove(model.getEliminations());
            DrillGrader.Result result = DrillGrader.grade(state, c.drill().strategy(), c.puzzle().getSolution(), answer);
            assertEquals(Verdict.CORRECT, result.verdict());
            assertEquals(model, result.move());
        }
    }

    @Test
    void partOfAnEliminationIsEnough() {
        for (Case c : eliminationCases()) {
            SolverSearchState state = state(c.drill());
            Move model = DrillGrader.modelMove(state, c.drill().strategy()).orElseThrow();
            Remove one = new Remove(List.of(model.getEliminations().getFirst()));
            assertEquals(Verdict.CORRECT, DrillGrader.grade(state, c.drill().strategy(), c.puzzle().getSolution(), one).verdict());
        }
    }

    @Test
    void removingACellsAnswerIsWrong() {
        for (Case c : CASES) {
            SolverSearchState state = state(c.drill());
            BoardPosition cell = firstEmpty(state);
            int answer = c.puzzle().getSolution()[cell.getRow()][cell.getCol()];
            Remove remove = new Remove(List.of(new Move.Candidate(cell, answer)));
            assertEquals(Verdict.WRONG, DrillGrader.grade(state, c.drill().strategy(), c.puzzle().getSolution(), remove).verdict());
        }
    }

    @Test
    void theRightDigitWithoutTheTechniqueIsNotIt() {
        // An elimination drill has no single on the board, so no placement is its technique's.
        for (Case c : eliminationCases()) {
            SolverSearchState state = state(c.drill());
            BoardPosition cell = firstEmpty(state);
            int[][] solution = c.puzzle().getSolution();
            Place right = new Place(cell, solution[cell.getRow()][cell.getCol()]);
            assertEquals(Verdict.NOT_THIS_TECHNIQUE, DrillGrader.grade(state, c.drill().strategy(), solution, right).verdict());
        }
    }

    @Test
    void aWrongDigitIsWrong() {
        for (Case c : CASES) {
            SolverSearchState state = state(c.drill());
            BoardPosition cell = firstEmpty(state);
            int[][] solution = c.puzzle().getSolution();
            int wrong = Arrays.stream(RULES.getUniqueDigits())
                    .filter(d -> d != solution[cell.getRow()][cell.getCol()])
                    .findFirst().orElseThrow();
            assertEquals(Verdict.WRONG, DrillGrader.grade(state, c.drill().strategy(), solution, new Place(cell, wrong)).verdict());
        }
    }

    @Test
    void answersThatDontFitTheBoardAreRejected() {
        Case c = CASES.getFirst();
        SolverSearchState state = state(c.drill());
        int[][] solution = c.puzzle().getSolution();
        BoardPosition filled = filled(state);
        StrategyEnum strategy = c.drill().strategy();
        assertThrows(IllegalArgumentException.class,
                () -> DrillGrader.grade(state, strategy, solution, new Place(filled, state.getValue(filled))));
        assertThrows(IllegalArgumentException.class,
                () -> DrillGrader.grade(state, strategy, solution, new Remove(List.of())));
        assertThrows(IllegalArgumentException.class,
                () -> DrillGrader.grade(state, strategy, solution,
                        new Remove(List.of(new Move.Candidate(filled, state.getValue(filled))))));
    }

    private static List<Case> eliminationCases() {
        List<Case> cases = CASES.stream().filter(c -> !c.drill().strategy().placesDigits()).toList();
        assertFalse(cases.isEmpty());
        return cases;
    }

    private static SolverSearchState state(Drill drill) {
        return drill.state(RULES);
    }

    private static BoardPosition firstEmpty(SolverSearchState state) {
        return cells().stream().filter(state::isEmpty).findFirst().orElseThrow();
    }

    private static BoardPosition filled(SolverSearchState state) {
        return cells().stream().filter(p -> !state.isEmpty(p)).findFirst().orElseThrow();
    }

    private static List<BoardPosition> cells() {
        List<BoardPosition> cells = new ArrayList<>();
        for (int i = 0; i < RULES.getSize() * RULES.getSize(); i++) {
            cells.add(new BoardPosition(i / RULES.getSize(), i % RULES.getSize()));
        }
        return cells;
    }

    @Test
    void aBoardThatBreaksTheRulesGivesNone() {
        int[][] broken = new int[RULES.getSize()][RULES.getSize()];
        broken[0][0] = 7; // 7 isn't a digit of Pidoku
        assertTrue(DrillExtractor.extract(RULES, broken).isEmpty());
    }
}
