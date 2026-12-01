package dev.noahheller.pidokuengine.explain;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.practice.DrillExtractor;
import dev.noahheller.pidokuengine.practice.DrillGrader;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Writes the frontend's practice lessons ({@code pidoku-frontend/src/practice/lessons.json}): for
 * each technique practice covers, a worked example and three boards to try, each a moment from a
 * real puzzle's solve as {@link DrillExtractor} cuts drills (singles on the digits alone, the rest
 * with the solver's notes), and every move the technique makes on it so the frontend can check
 * answers without the API. Lessons are free and work offline; only drills
 * need the API.
 *
 * <p>Run {@code ./gradlew :pidoku-engine:exportLessons} after changing the boards or the wording.
 * {@code LessonExportTest} fails while the committed file is out of date.
 *
 * <p>Each board is a puzzle's givens and a step of its solve, picked with
 * {@code LessonBoardFinder} (test sources). The export replays the solve to that step and fails
 * if the easiest move there isn't the lesson's technique, so an engine change that moves a board
 * away from its technique is caught here; pick new boards with the finder then.
 *
 * <p>The quads aren't covered: in 900 generated puzzles across every difficulty, a naked quad was
 * needed once and a hidden quad never.
 *
 * <p>It also writes the combo lessons ({@code pidoku-api/src/main/resources/practice/combos.json}),
 * which only supporters get, so the API serves them rather than the frontend bundling them. A
 * combo board is a moment where an elimination technique is the easiest move and taking its
 * candidates out leaves a single: the player finds the technique, then the single it opened.
 * Picked with {@code ComboBoardFinder}; {@code LessonExportTest} checks this file too.
 */
public final class LessonExport {

    /** A board: the solve of {@code givens} (row-major, 0 for empty) just before step {@code step}. */
    record Board(String givens, int step) {
    }

    /** Per technique, cheapest first: the worked example, then the boards to try. */
    static final Map<StrategyEnum, List<Board>> BOARDS = new EnumMap<>(StrategyEnum.class);

    static {
        BOARDS.put(StrategyEnum.HIDDEN_SINGLE_BOX, List.of(
                new Board("214056000006005400559320106050652014040000050090400605900103060430005200065290301", 10), // Easy seed 120, 30 empty, 69 notes, 1 move(s)
                new Board("000059620429150105050020000000090000005030911100004500900000400356140519510910203", 11), // Easy seed 70, 32 empty, 76 notes, 1 move(s)
                new Board("340100000050000912109050060150000000020006001000301550900054500000013400030002005", 15), // Medium seed 5, 36 empty, 94 notes, 1 move(s)
                new Board("002450000400110005650030400040100515036004901100500600900051006301690102560001300", 3) // Easy seed 17, 40 empty, 104 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.HIDDEN_SINGLE_LINE, List.of(
                new Board("409601055650100201100200090036001100000350010000000026004500560005000009290100000", 13), // Medium seed 65, 36 empty, 92 notes, 1 move(s)
                new Board("000005040104900205005000690100004500016000150300051000502003000060410005430010009", 14), // Medium seed 35, 36 empty, 98 notes, 1 move(s)
                new Board("010009400050021019100000020090514030463152000001093100000000510015035100100006054", 5), // Medium seed 47, 40 empty, 119 notes, 1 move(s)
                new Board("106000001400100000320451000903054010010000090054021503000500629000000045200016005", 7) // Medium seed 41, 41 empty, 116 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.NAKED_SINGLE, List.of(
                new Board("000000006420000035500006254040013600100900002090040310061050401004002050000430500", 15), // Medium seed 73, 34 empty, 86 notes, 1 move(s)
                new Board("035000201014030050000050000300600000000010309115000602090100520200103004000900056", 16), // Medium seed 37, 35 empty, 98 notes, 1 move(s)
                new Board("210090500600210004003000000421000350055600009100030540032500015000000090050540100", 13), // Medium seed 21, 36 empty, 91 notes, 1 move(s)
                new Board("300100000055000912009000060050000000000096100000321050900004500200013400034000005", 18) // Hard seed 5, 36 empty, 96 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.NAKED_PAIR, List.of(
                new Board("100630005000005030001400000000310940005010020040000100000003600105000000506002004", 42), // Fiendish seed 138, 15 empty, 35 notes, 1 move(s)
                new Board("000104600000300000950000204000203005001000100500006000003051002520000906000050400", 38), // Fiendish seed 121, 19 empty, 40 notes, 1 move(s)
                new Board("005000500000290000100000560100050000900142300001500010005060010000304000500009050", 38), // Fiendish seed 36, 19 empty, 45 notes, 1 move(s)
                new Board("030005004050900100405001005310610000100040010500000450005100000002031010500000020", 33) // Hard seed 45, 20 empty, 47 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.TWIN_SPLIT, List.of(
                new Board("000006511005300000011005000050000130000539000002010009009000051051000340400002050", 20), // Hard seed 28, 33 empty, 95 notes, 1 move(s)
                new Board("101000506000500352000300000401000900050020000605410000300502090000004050002000001", 24), // Hard seed 6, 31 empty, 85 notes, 1 move(s)
                new Board("023101600005300000050690030000040950000900003509000060600050092500500300050000001", 17), // Hard seed 14, 36 empty, 95 notes, 1 move(s)
                new Board("040009010000006591002000043009000050005164000360091000600500005001000001090001034", 13) // Hard seed 11, 39 empty, 105 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.INTERSECTION_REMOVAL, List.of(
                new Board("400009305020050060000040002001010000500160005003005900001000000500000006000056023", 41), // Fiendish seed 1, 15 empty, 33 notes, 1 move(s)
                new Board("000000056011005340400000000020100005300640000000900060003005009000020110500001200", 39), // Fiendish seed 79, 18 empty, 40 notes, 1 move(s)
                new Board("000500101000906200020000603050000500000309004005001010000003000061010000401510000", 39), // Fiendish seed 35, 21 empty, 49 notes, 1 move(s)
                new Board("100010002001000500050010050100036000000005400003900060009050100600000003050004590", 32) // Fiendish seed 20, 25 empty, 55 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.HIDDEN_PAIR, List.of(
                new Board("520009500300050000500000001001155000002190004000000010000000005030420000090010065", 36), // Fiendish seed 99, 21 empty, 47 notes, 1 move(s)
                new Board("020090550600030100010400200012003005506000000300000000000100600900000001505100090", 33), // Fiendish seed 39, 25 empty, 55 notes, 1 move(s)
                new Board("009500500003000000020645005060000000500110009900000020030000000000101300100050500", 34), // Fiendish seed 140, 24 empty, 62 notes, 1 move(s)
                new Board("050001500003000009011000020000040003000109106405500000500500000002000060006032090", 32) // Fiendish seed 115, 26 empty, 63 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.NAKED_TRIPLE, List.of(
                new Board("100000020009000000055000094000500042045030000100210006000500001050000500000015260", 32), // Fiendish seed 70, 30 empty, 68 notes, 1 move(s)
                new Board("061000109001000120000000003000000410050000200002100001090030000504050000520150090", 30), // Fiendish seed 97, 27 empty, 68 notes, 1 move(s)
                new Board("000020150010030000004000900090400000031162004001100500040900056102000000000006000", 30), // Fiendish seed 50, 27 empty, 66 notes, 1 move(s)
                new Board("000100001011060405000005010504000030523050004100500002000002000100050006065490025", 19) // Expert seed 93, 35 empty, 87 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.HIDDEN_TRIPLE, List.of(
                new Board("000010000014300050505000200000290005003006000006040159000102100055000004100009000", 30), // Expert seed 118, 31 empty, 67 notes, 1 move(s)
                new Board("000460000020093005041000601090000010006050500005001400005900020000530000000600300", 28), // Fiendish seed 12, 32 empty, 79 notes, 1 move(s)
                new Board("000000000013010000010500043600105000009020000050004650031900000000405050500106900", 25), // Expert seed 30, 34 empty, 82 notes, 1 move(s)
                new Board("006105000000004000110059005100500000032000409001000001003100050401020600000055200", 24) // Expert seed 101, 34 empty, 87 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.X_WING, List.of(
                new Board("001000910000602000000003010340000000006300120009004100050450000900050500050200400", 40), // Fiendish seed 92, 16 empty, 36 notes, 1 move(s)
                new Board("010003000235405010000501400029001000300060001004000250100100560055006000000150030", 32), // Expert seed 54, 21 empty, 47 notes, 1 move(s)
                new Board("090040052000000000000160103036000100000005005000020010001416000000010500450290000", 35), // Fiendish seed 18, 22 empty, 47 notes, 1 move(s)
                new Board("000039040050540301060500500903600200000100010006000001000005000020005500000060004", 34) // Fiendish seed 125, 22 empty, 47 notes, 1 move(s)
        ));
        BOARDS.put(StrategyEnum.W_WING, List.of(
                new Board("090400003600030020055060000005000091009015051000000000040002000001095200010000006", 43), // Fiendish seed 129, 15 empty, 30 notes, 1 move(s)
                new Board("400000100050002000011095600000960000004000025000010010050010050600050001900000403", 40), // Fiendish seed 14, 17 empty, 37 notes, 1 move(s)
                new Board("000300021520000010600005040100000065505140000090000005010260000003050000000050004", 41), // Fiendish seed 102, 19 empty, 42 notes, 1 move(s)
                new Board("050006002400050050000400003550000100000510500000100091006110300000900060032000000", 39) // Fiendish seed 132, 22 empty, 46 notes, 1 move(s)
        ));
    }

    /**
     * Combo lessons, per elimination technique: the worked example, then the boards to try. On each,
     * the technique has exactly one move, and making it leaves a single.
     */
    static final Map<StrategyEnum, List<Board>> COMBOS = new EnumMap<>(StrategyEnum.class);

    static {
        COMBOS.put(StrategyEnum.NAKED_PAIR, List.of(
                new Board("100600005000005030001400000001010945005010020040000050000003600105000000506002004", 42), // Fiendish seed 138, 15 empty, 35 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("000014023000000000310200069000010100602095000009100200000001100050000015400900000", 32), // Fiendish seed 46, 25 empty, 60 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("005000500000295000100000560100050000900042300001500010005060010000304000500009050", 36), // Fiendish seed 36, 20 empty, 49 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("010000000000050304545000000000053000000000101400901026000410105006500005090001000", 30) // Fiendish seed 135, 26 empty, 62 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
        ));
        COMBOS.put(StrategyEnum.INTERSECTION_REMOVAL, List.of(
                new Board("000091000902400000050000020000000000050040035004030011005950000030105600000100015", 33), // Fiendish seed 131, 25 empty, 55 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("094000010010009002500030060015001020500040000000000350100100009150106000000000030", 29), // Fiendish seed 48, 27 empty, 64 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("001105002010400300000500000260090000001000020500000615000003900000052063300604011", 25), // Expert seed 38, 29 empty, 68 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("201510050000500500600013000000002500011900000000030060039000000020000040005000126", 28) // Fiendish seed 95, 29 empty, 68 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
        ));
        COMBOS.put(StrategyEnum.HIDDEN_PAIR, List.of(
                new Board("030000006000005010500500000200045000004003061090600003005050040020001000100302900", 32), // Fiendish seed 71, 27 empty, 64 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("100000000100001003050000200000030002031006590490010005050900500500400300201010900", 27), // Expert seed 9, 28 empty, 73 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("500094010015000000000030210461012000001060000000100005030001000600000095005300000", 29), // Fiendish seed 6, 29 empty, 67 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("000300900500600000000005050506200110000090204001040000060023005130000005020100000", 27) // Fiendish seed 58, 31 empty, 75 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
        ));
        COMBOS.put(StrategyEnum.NAKED_TRIPLE, List.of(
                new Board("000000000013010000010560043601100000009020000000004650031900000000405050500106900", 25), // Expert seed 30, 31 empty, 71 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("003290506000500500011000009000000600000503001041000020050006000100104000590000400", 25), // Fiendish seed 148, 34 empty, 84 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_BOX
                new Board("000204009055060004900003050000006000031000600025000590460010031100000000000015000", 23), // Expert seed 139, 34 empty, 89 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("000500110003500005005100293105001009006050000000000100060000010500020000002903041", 15) // Expert seed 24, 44 empty, 129 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
        ));
        COMBOS.put(StrategyEnum.HIDDEN_TRIPLE, List.of(
                new Board("102000105000900060000050140300415050041390001000000300015020030010000001030001602", 19), // Expert seed 143, 37 empty, 102 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("004100000000000005900450530190000650001950300003000024000200100000000001645000002", 19), // Expert seed 5, 38 empty, 103 notes, 1 move(s), then 2 single(s), HIDDEN_SINGLE_BOX
                new Board("900405000005001001000005630100000012003050000000040096001000000600500005501056901", 16), // Expert seed 1, 39 empty, 104 notes, 1 move(s), then 2 single(s), HIDDEN_SINGLE_LINE
                new Board("004000000110000000950200030050000060300002050600400100000361910000000400010050013", 13) // Fiendish seed 59, 49 empty, 137 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_BOX
        ));
        COMBOS.put(StrategyEnum.X_WING, List.of(
                new Board("106001000120500000000200003000000000000011400090602500000500560450020100000005025", 32), // Fiendish seed 133, 25 empty, 55 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("940000201060000050005011500000010000010601000000003405000520600200006010410000020", 32), // Expert seed 137, 24 empty, 60 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("100209040200040301060501500900004000040150000106002001001000009401000500095061000", 23), // Expert seed 125, 30 empty, 71 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("900000040005025010150600000230000900105910003010030000000050092590510306050000001", 19) // Expert seed 14, 33 empty, 86 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
        ));
        COMBOS.put(StrategyEnum.W_WING, List.of(
                new Board("000020150010030000004000900090400000031162004001100500040900056102000000000006000", 31), // Fiendish seed 50, 27 empty, 61 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_BOX
                new Board("540010000020100001000905000505300060000000900300024100100060045002003005060000000", 18), // Fiendish seed 32, 41 empty, 113 notes, 1 move(s), then 1 single(s), NAKED_SINGLE
                new Board("000460000000001000900000231090500011540005009026000500000091010005004105000000000", 20), // Fiendish seed 63, 41 empty, 116 notes, 1 move(s), then 1 single(s), HIDDEN_SINGLE_LINE
                new Board("000100350061000100200003050010100000900020000004031000040396001003005100000005000", 32) // Fiendish seed 53, 25 empty, 62 notes, 1 move(s), then 2 single(s), HIDDEN_SINGLE_LINE
        ));
    }

    private LessonExport() {
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 2) {
            System.err.println("Usage: LessonExport <lessons.json> <combos.json>");
            System.exit(2);
        }
        write(Path.of(args[0]), json());
        write(Path.of(args[1]), combosJson());
    }

    private static void write(Path out, String json) throws IOException {
        Files.createDirectories(out.toAbsolutePath().getParent());
        Files.writeString(out, json, StandardCharsets.UTF_8);
        System.out.println("Wrote " + out.toAbsolutePath());
    }

    /** The lessons file's contents. */
    public static String json() {
        PidokuRules rules = new PidokuRules(9);
        List<Map<String, Object>> lessons = new ArrayList<>();
        for (Map.Entry<StrategyEnum, List<Board>> entry : BOARDS.entrySet()) {
            StrategyEnum strategy = entry.getKey();
            List<Board> boards = entry.getValue();
            Map<String, Object> lesson = new LinkedHashMap<>();
            lesson.put("strategy", strategy.name());
            lesson.put("tier", strategy.getTier().name());
            lesson.put("example", board(rules, strategy, boards.getFirst()));
            lesson.put("practice", boards.subList(1, boards.size()).stream().map(b -> board(rules, strategy, b)).toList());
            lessons.add(lesson);
        }
        return file(rules, "lessons", lessons);
    }

    /** The combo lessons file's contents: for each technique, an example and the boards to try, each in two stages. */
    public static String combosJson() {
        PidokuRules rules = new PidokuRules(9);
        List<Map<String, Object>> combos = new ArrayList<>();
        for (Map.Entry<StrategyEnum, List<Board>> entry : COMBOS.entrySet()) {
            StrategyEnum strategy = entry.getKey();
            List<Board> boards = entry.getValue();
            Map<String, Object> combo = new LinkedHashMap<>();
            combo.put("strategy", strategy.name());
            combo.put("tier", strategy.getTier().name());
            combo.put("example", combo(rules, strategy, boards.getFirst()));
            combo.put("practice", boards.subList(1, boards.size()).stream().map(b -> combo(rules, strategy, b)).toList());
            combos.add(combo);
        }
        return file(rules, "combos", combos);
    }

    private static String file(PidokuRules rules, String key, List<Map<String, Object>> entries) {
        Map<String, Object> file = new LinkedHashMap<>();
        file.put("comment", "Generated by ./gradlew :pidoku-engine:exportLessons (LessonExport). Don't edit by hand.");
        file.put("size", rules.getSize());
        file.put(key, entries);
        try {
            return new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT).writeValueAsString(file)
                    .replace("\r\n", "\n") + "\n";
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** The board at a lesson's step: its digits and the notes shown, and the puzzle's solution. */
    private record Moment(int[][] digits, int[] notes, int[][] solution) {
    }

    /**
     * Replays the solve of {@code board}'s puzzle to its step, where the easiest move must be
     * {@code strategy}'s, and cuts the board there as {@link DrillExtractor} cuts drills.
     */
    private static Moment replay(PidokuRules rules, StrategyEnum strategy, Board board) {
        SolverSearchState state = SolverSearchState.from(rules, grid(board.givens(), rules.getSize()));
        if (!state.isValid()) throw new IllegalStateException("Lesson board breaks the rules: " + board);
        int[][] digits = null;
        int[] notes = null;
        for (int step = 0; !SearchUtils.isSolved(state); step++) {
            NextMove next = HumanPidokuSolver.nextMove(state)
                    .orElseThrow(() -> new IllegalStateException("Lesson puzzle can't be finished with logic: " + board));
            if (step == board.step()) {
                Drill drill = DrillExtractor.drillAt(rules, state, next.strategy(), step)
                        .filter(d -> d.strategy() == strategy)
                        .orElseThrow(() -> new IllegalStateException(board + " needs " + next.strategy() + ", not " + strategy
                                + ". Pick a new board with LessonBoardFinder (ComboBoardFinder for a combo)."));
                digits = drill.board();
                notes = drill.notes();
            }
            next.move().applyTo(state);
        }
        if (digits == null) throw new IllegalStateException(board + ": the solve has no step " + board.step());
        return new Moment(digits, notes, state.toArray());
    }

    /**
     * One board as the frontend reads it: digits, notes (bit {@code 1 << digit} per candidate), the
     * solution, every move the technique makes on it, and the move to show (the solver's).
     */
    private static Map<String, Object> board(PidokuRules rules, StrategyEnum strategy, Board board) {
        Moment moment = replay(rules, strategy, board);
        SolverSearchState before = Drill.state(rules, moment.digits(), moment.notes());
        Move model = DrillGrader.modelMove(before, strategy).orElseThrow();
        return board(rules.getSize(), moment, moment.notes(),
                strategy.getStrategy().findAll(before).stream().map(m -> move(m, rules.getSize())).toList(),
                MoveExplainer.explain(strategy, model, before));
    }

    private static Map<String, Object> board(int size, Moment moment, int[] notes, List<Map<String, Object>> moves, Explanation step) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("board", flat(moment.digits()));
        out.put("notes", notes);
        out.put("solution", flat(moment.solution()));
        out.put("moves", moves);
        out.put("step", TutorialExport.explained(step, size));
        return out;
    }

    /**
     * A combo board in its two stages. {@code first}: the technique's board, as in a lesson.
     * {@code then}: the same board once the technique's candidates are out, with every single it
     * opened (each with its own explanation, since the player may find any of them) and the one
     * the solver would make as {@code step}.
     */
    private static Map<String, Object> combo(PidokuRules rules, StrategyEnum strategy, Board board) {
        int size = rules.getSize();
        Moment moment = replay(rules, strategy, board);
        SolverSearchState before = Drill.state(rules, moment.digits(), moment.notes());
        List<Move> moves = strategy.getStrategy().findAll(before);
        if (moves.size() != 1) {
            throw new IllegalStateException(board + " has " + moves.size() + " " + strategy
                    + " moves; a combo board needs one, so it's clear which opens the single. Pick another with ComboBoardFinder.");
        }
        Move model = moves.getFirst();

        SolverSearchState after = Drill.state(rules, moment.digits(), moment.notes());
        model.applyTo(after);
        NextMove next = HumanPidokuSolver.nextMove(after)
                .filter(n -> n.strategy().isSingle())
                .orElseThrow(() -> new IllegalStateException(board + ": the " + strategy + " doesn't leave a single. Pick another with ComboBoardFinder."));
        // Every single now on the board, each once (the easiest technique that finds it).
        Map<Integer, Map<String, Object>> singles = new LinkedHashMap<>();
        for (StrategyEnum single : StrategyEnum.values()) {
            if (!single.isSingle()) continue;
            for (Move m : single.getStrategy().findAll(after)) {
                Map<String, Object> placement = move(m, size);
                placement.put("step", TutorialExport.explained(MoveExplainer.explain(single, m, after), size));
                singles.putIfAbsent((Integer) placement.get("cell") * 10 + m.getValue(), placement);
            }
        }

        Map<String, Object> first = new LinkedHashMap<>();
        first.put("strategy", strategy.name());
        first.putAll(board(size, moment, moment.notes(), List.of(move(model, size)), MoveExplainer.explain(strategy, model, before)));
        Map<String, Object> then = new LinkedHashMap<>();
        then.put("strategy", next.strategy().name());
        then.putAll(board(size, moment, Drill.notesOf(after), List.copyOf(singles.values()),
                MoveExplainer.explain(next.strategy(), next.move(), after)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("first", first);
        out.put("then", then);
        return out;
    }

    /** A move as {@code {cell, digit}} for a placement or {@code {eliminations: [...]}}, cells row-major. */
    private static Map<String, Object> move(Move move, int size) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (move.isPlacement()) {
            out.put("cell", TutorialExport.index(move.getPosition(), size));
            out.put("digit", move.getValue());
        } else {
            out.put("eliminations", move.getEliminations().stream()
                    .map(c -> TutorialExport.ordered("cell", TutorialExport.index(c.position(), size), "digit", c.value()))
                    .toList());
        }
        return out;
    }

    private static int[][] grid(String digits, int size) {
        int[][] grid = new int[size][size];
        for (int i = 0; i < size * size; i++) grid[i / size][i % size] = digits.charAt(i) - '0';
        return grid;
    }

    private static int[] flat(int[][] grid) {
        return Arrays.stream(grid).flatMapToInt(Arrays::stream).toArray();
    }
}
