package dev.noahheller.pidokuengine.golden;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolvePatterns;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.SolveTrace;
import dev.noahheller.pidokuengine.strategy.Move;

import java.lang.reflect.RecordComponent;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.SplittableRandom;

import static dev.noahheller.pidokuengine.PidokuTestSupport.rules;

/**
 * Made-up solves of the golden puzzles and a few harder ones, compared with the solver: what {@link GoldenExport} hashes
 * into {@code comparison.txt}. The logs are messier than real ones, to reach every part of
 * {@link SolveComparison}: wrong digits, erases, digits written again, hints, notes, notes passes,
 * play on another device and moments the player said they weren't stuck at.
 */
final class ComparisonCases {

    /** Made-up solves of each puzzle. */
    private static final int LOGS = 16;
    /** Past any solver run, so a slow machine gets the same results as a fast one. */
    private static final Duration UNLIMITED = Duration.ofMinutes(10);

    /** A puzzle that needs each technique. The generated ones hardly need an elimination between them. */
    private static final Map<String, String> TECHNIQUES = new LinkedHashMap<>();

    static {
        TECHNIQUES.put("NAKED_PAIR", "100630005000005030001400000000310940005010020040000100000003600105000000506002004");
        TECHNIQUES.put("TWIN_SPLIT", "000006511005300000011005000050000130000539000002010009009000051051000340400002050");
        TECHNIQUES.put("INTERSECTION_REMOVAL", "400009305020050060000040002001010000500160005003005900001000000500000006000056023");
        TECHNIQUES.put("HIDDEN_PAIR", "520009500300050000500000001001155000002190004000000010000000005030420000090010065");
        TECHNIQUES.put("NAKED_TRIPLE", "100000020009000000055000094000500042045030000100210006000500001050000500000015260");
        TECHNIQUES.put("HIDDEN_TRIPLE", "000010000014300050505000200000290005003006000006040159000102100055000004100009000");
        TECHNIQUES.put("X_WING", "001000910000602000000003010340000000006300120009004100050450000900050500050200400");
        TECHNIQUES.put("W_WING", "090400003600030020055060000005000091009015051000000000040002000001095200010000006");
    }

    private ComparisonCases() {
    }

    /** One comparison, and the moments {@link SolvePatterns} reads from it. */
    record Case(String name, SolveComparison comparison, SolvePatterns.Solve solve) {

        /** All of it as text, the same on every run. */
        String text() {
            return render(comparison) + "\n" + render(solve) + "\n";
        }
    }

    /** Every log of every puzzle, once with all the time it needs and once with none. */
    static List<Case> of(List<GoldenExport.GenerationCase> puzzles) {
        PidokuRules rules = rules();
        List<Case> cases = new ArrayList<>();
        for (GoldenExport.GenerationCase puzzle : puzzles) {
            if (puzzle.puzzle() != null) addCases(cases, rules, puzzle.profile() + "-" + puzzle.seed(), puzzle.puzzle());
        }
        TECHNIQUES.forEach((technique, puzzle) -> addCases(cases, rules, technique, puzzle));
        return cases;
    }

    private static void addCases(List<Case> cases, PidokuRules rules, String puzzle, String digits) {
        int[][] givens = grid(digits, rules.getSize());
        int[][] solution = new HumanPidokuSolver(rules).solve(givens).getSolution();
        for (int i = 0; i < LOGS; i++) {
            Log log = new Player(rules, givens, solution, i).play();
            String name = puzzle + "/log" + i;
            cases.add(compare(name + "/full", rules, givens, solution, log, UNLIMITED));
            cases.add(compare(name + "/no-time", rules, givens, solution, log, Duration.ZERO));
        }
    }

    private static Case compare(String name, PidokuRules rules, int[][] givens, int[][] solution, Log log, Duration budget) {
        SolveComparison comparison = SolveComparison.of(rules, givens, solution, log.placements(), log.hints(), log.notes(),
                log.known(), log.notStuck(), budget);
        SolvePatterns.Group group = new SolvePatterns.Group("ANY", !comparison.notesPasses().isEmpty());
        return new Case(name, comparison, SolvePatterns.Solve.of(group, log.placements(), comparison));
    }

    /** What the browser would send. */
    private record Log(List<Placement> placements, List<Long> hints, List<NoteEdit> notes, List<NotesSpan> known, List<Long> notStuck) {
    }

    /** Plays one solve, every choice drawn from the seed. */
    private static final class Player {
        private final PidokuRules rules;
        private final int size;
        private final int[][] solution;
        private final int[][] board;
        private final SplittableRandom random;
        private final boolean takesNotes;
        /** How often a note leaves out the cell's own digit. */
        private final double sloppy;
        /** How often they go wrong, look for a hint and so on, next to the usual. */
        private final double messy;
        /** Their notes are every candidate the digits leave: narrowed down at random, there would always be a single open. */
        private final boolean fullNotes;
        private final Deque<Integer> toFill = new ArrayDeque<>();
        /** The cells the solver fills right after an elimination: where a player stalls. */
        private final Set<Integer> hard = new HashSet<>();

        private final List<Placement> placements = new ArrayList<>();
        private final List<Long> hints = new ArrayList<>();
        private final List<NoteEdit> notes = new ArrayList<>();
        private final List<NotesSpan> known = new ArrayList<>();
        private final List<Long> notStuck = new ArrayList<>();
        private long now = 0;

        Player(PidokuRules rules, int[][] givens, int[][] solution, long seed) {
            this.rules = rules;
            this.size = rules.getSize();
            this.solution = solution;
            this.board = Arrays.stream(givens).map(int[]::clone).toArray(int[][]::new);
            this.random = new SplittableRandom(seed);
            this.takesNotes = seed % 2 == 0;
            this.sloppy = seed % 8 < 4 ? 0.02 : 0.3;
            this.messy = seed % 16 < 8 ? 1 : 0.2;
            this.fullNotes = seed % 16 >= 8;
            // The solver's order for half of the logs (what each digit needed is then mostly a
            // single), any order for the rest (most digits then need a run of the solver).
            List<Integer> order = solversOrder(givens);
            List<Integer> cells = seed % 4 < 2 ? order : emptyCells();
            if (seed % 4 >= 2) Collections.shuffle(cells, random);
            toFill.addAll(cells);
        }

        Log play() {
            while (!toFill.isEmpty()) {
                int cell = toFill.poll();
                long before = now;
                if (chance(0.03 * messy)) playElsewhere();
                if (chance(0.1)) notesPass();
                if (takesNotes && chance(0.4)) note(emptyCells());
                if (hard.contains(cell) && chance(0.6)) {
                    if (takesNotes && chance(0.6)) noteElimination();
                    now += random.nextLong(40_000, 400_000);
                } else {
                    think();
                }
                if (chance(0.12 * messy)) writeWrong(cell);
                if (chance(0.08 * messy)) hint();
                write(cell, digitAt(cell));
                if (takesNotes && chance(0.3)) note(emptyCells());
                if (chance(0.05 * messy)) write(cell, digitAt(cell));
                if (chance(0.04 * messy)) {
                    write(cell, PidokuRules.EMPTY);
                    toFill.addLast(cell);
                }
                if (now - before > 30_000 && chance(0.15)) notStuck.add(placements.getLast().t());
            }
            return new Log(placements, hints, notes, takesNotes ? List.of() : known, notStuck);
        }

        private boolean chance(double p) {
            return random.nextDouble() < p;
        }

        private int digitAt(int cell) {
            return solution[cell / size][cell % size];
        }

        /** Play on another device: the log has only that the clock moved on, not the digits filled in there. */
        private void playElsewhere() {
            now += 60_000;
            placements.add(Placement.resumed(now));
            for (int i = random.nextInt(5); i > 0 && !toFill.isEmpty(); i--) {
                int cell = toFill.pollLast();
                board[cell / size][cell % size] = digitAt(cell);
            }
        }

        /** Mostly ordinary thinks, with some digits found together and some long stalls. */
        private void think() {
            double kind = random.nextDouble();
            if (kind < 0.2) now += random.nextLong(200, 1_500);
            else if (kind < 0.85) now += random.nextLong(2_000, 15_000);
            else now += random.nextLong(30_000, 180_000);
        }

        private void write(int cell, int digit) {
            now += random.nextLong(100, 900);
            placements.add(new Placement(now, cell, digit));
            board[cell / size][cell % size] = digit;
        }

        /** A wrong digit (a plausible one, half the time), sometimes in another cell, and mostly erased before going on. */
        private void writeWrong(int cell) {
            List<Integer> empty = emptyCells();
            int at = chance(0.7) ? cell : empty.get(random.nextInt(empty.size()));
            int plausible = SolverSearchState.from(rules, rightDigits()).candidateMask(at / size, at % size);
            boolean guess = chance(0.5);
            int[] digits = Arrays.stream(rules.getUniqueDigits())
                    .filter(d -> d != digitAt(at) && (!guess || (plausible & (1 << d)) != 0)).toArray();
            if (digits.length == 0) return;
            int digit = digits[random.nextInt(digits.length)];
            write(at, digit);
            think();
            // One left on the board outside the cell being filled is put right when its turn comes.
            if (chance(0.7)) write(at, PidokuRules.EMPTY);
        }

        private void hint() {
            int steps = random.nextInt(1, 4);
            for (int i = 0; i < steps; i++) {
                now += random.nextLong(500, 4_000);
                hints.add(now);
                // What the hint showed goes into the notes, sometimes.
                if (takesNotes && chance(0.5)) note(emptyCells());
            }
        }

        /** Notes across the board, or without notes to send, just when they were filled in. */
        private void notesPass() {
            long from = now + 500;
            if (takesNotes) {
                for (int cell : emptyCells()) {
                    now += random.nextLong(300, 1_200);
                    noteIn(cell, 0.1);
                }
            } else {
                now += random.nextLong(10_000, 60_000);
                known.add(new NotesSpan(from, now));
            }
        }

        /** The notes of a few cells, narrowed down. */
        private void note(List<Integer> empty) {
            for (int i = 0; i < 5 && !empty.isEmpty(); i++) {
                now += random.nextLong(200, 1_500);
                noteIn(empty.get(random.nextInt(empty.size())), 0.6);
            }
        }

        /** What the digits on the board leave in the cell, less some of the wrong ones, and now and then less the right one. */
        private void noteIn(int cell, double leaveOut) {
            int mask = 0;
            SolverSearchState state = SolverSearchState.from(rules, rightDigits());
            for (int digit : rules.getUniqueDigits()) {
                boolean candidate = (state.candidateMask(cell / size, cell % size) & (1 << digit)) != 0;
                if (candidate && !chance(digit == digitAt(cell) ? sloppy : fullNotes ? 0 : leaveOut)) mask |= 1 << digit;
            }
            notes.add(new NoteEdit(now, cell, mask));
        }

        /** Notes the elimination the solver would make next, if that's what the board needs. */
        private void noteElimination() {
            SolverSearchState state = SolverSearchState.from(rules, rightDigits());
            Move move = HumanPidokuSolver.nextMove(state).map(HumanPidokuSolver.NextMove::move).orElse(null);
            if (move == null || move.isPlacement()) return;
            move.applyTo(state);
            boolean leavesOutTheRightDigit = chance(2 * sloppy);
            for (Move.Candidate removed : move.getEliminations()) {
                int row = removed.position().getRow(), col = removed.position().getCol();
                int mask = state.candidateMask(row, col);
                int others = mask & ~(1 << solution[row][col]);
                if (leavesOutTheRightDigit && others != 0) mask = others;
                now += random.nextLong(200, 1_500);
                notes.add(new NoteEdit(now, row * size + col, mask));
            }
        }

        private int[][] rightDigits() {
            int[][] right = new int[size][size];
            for (int cell = 0; cell < size * size; cell++) {
                int digit = board[cell / size][cell % size];
                if (digit == digitAt(cell)) right[cell / size][cell % size] = digit;
            }
            return right;
        }

        /** The cells with no digit, wrong ones included, in reading order. */
        private List<Integer> emptyCells() {
            List<Integer> cells = new ArrayList<>();
            for (int cell = 0; cell < size * size; cell++) {
                if (board[cell / size][cell % size] == PidokuRules.EMPTY) cells.add(cell);
            }
            return cells;
        }

        /** The cells in the order the solver fills them. Notes the {@link #hard} ones on the way. */
        private List<Integer> solversOrder(int[][] givens) {
            List<Integer> cells = new ArrayList<>();
            boolean afterElimination = false;
            for (SolveTrace.Step step : new HumanPidokuSolver(rules).solve(givens).getSolveTrace().getSteps()) {
                if (step.isPlacement()) {
                    int cell = step.getPosition().getRow() * size + step.getPosition().getCol();
                    cells.add(cell);
                    if (afterElimination) hard.add(cell);
                }
                afterElimination = !step.isPlacement();
            }
            return cells;
        }
    }

    private static int[][] grid(String digits, int size) {
        int[][] grid = new int[size][size];
        for (int i = 0; i < size * size; i++) grid[i / size][i % size] = digits.charAt(i) - '0';
        return grid;
    }

    /**
     * A value as text, records component by component. Their own {@code toString} won't do: an
     * array's is different on every run. Goes by simple names, so moving a class changes nothing.
     */
    private static String render(Object value) {
        if (value instanceof int[] array) return Arrays.toString(array);
        if (value instanceof List<?> list) return list.stream().map(ComparisonCases::render).toList().toString();
        if (!(value instanceof Record)) return String.valueOf(value);
        StringBuilder text = new StringBuilder(value.getClass().getSimpleName()).append('{');
        for (RecordComponent component : value.getClass().getRecordComponents()) {
            try {
                text.append(component.getName()).append('=').append(render(component.getAccessor().invoke(value))).append(' ');
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException("Can't read " + component, e);
            }
        }
        return text.append('}').toString();
    }
}
