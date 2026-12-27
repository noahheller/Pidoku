package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.practice.DrillGrader;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Practice mode against drills cut from the fixture puzzle (a real Medium puzzle), whose solve
 * has hidden and naked singles, a naked pair and an intersection.
 */
@AutoConfigureMockMvc
class PracticeControllerTest extends IntegrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final PidokuRules RULES = new PidokuRules(9);
    private static final int[] SOLUTION = Grids.toCells(TestPuzzles.SOLUTION);

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    @Autowired
    DrillRefiller drillRefiller;

    @BeforeEach
    void storeDrills() {
        puzzleService.store(TestPuzzles.generated(Difficulty.MEDIUM), PuzzleSource.POOL);
        assertThat(drillRefiller.refill()).isPositive();
    }

    /** Starts a drill, finishing the technique's lesson first (drills open once it's done). */
    private MvcTestResult start(String uid, String strategy) {
        assertThat(mvc.put().uri("/api/practice/lessons/{strategy}", strategy).with(player(uid)).exchange())
                .hasStatus(HttpStatus.NO_CONTENT);
        return startWithoutLesson(uid, strategy);
    }

    private MvcTestResult startWithoutLesson(String uid, String strategy) {
        return mvc.post().uri("/api/practice/drills").with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"strategy\": \"" + strategy + "\"}")
                .exchange();
    }

    private MvcTestResult answer(String uid, long attemptId, String body) {
        return mvc.post().uri("/api/practice/drills/{id}/answer", attemptId).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }

    private MvcTestResult reveal(String uid, long attemptId) {
        return mvc.post().uri("/api/practice/drills/{id}/reveal", attemptId).with(player(uid)).exchange();
    }

    private MvcTestResult hint(String uid, long attemptId, int level) {
        return mvc.post().uri("/api/practice/drills/{id}/hint", attemptId).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"level\": " + level + "}")
                .exchange();
    }

    private JsonNode practice(String uid) throws Exception {
        return body(mvc.get().uri("/api/practice").with(player(uid)).exchange());
    }

    private static JsonNode body(MvcTestResult result) throws Exception {
        assertThat(result).hasStatusOk();
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static JsonNode problem(MvcTestResult result, HttpStatus status) throws Exception {
        assertThat(result).hasStatus(status);
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static JsonNode technique(JsonNode practice, String strategy) {
        return StreamSupport.stream(practice.get("techniques").spliterator(), false)
                .filter(t -> t.get("strategy").asString().equals(strategy))
                .findFirst().orElseThrow();
    }

    /** The move the engine would show for the drill, worked out from what the API sent. */
    private static Move modelMove(JsonNode drill) {
        int[] board = ints(drill.get("board"));
        int[] notes = ints(drill.get("notes"));
        var state = Drill.state(RULES, Grids.toGrid(board, 9), notes);
        return DrillGrader.modelMove(state, StrategyEnum.valueOf(drill.get("strategy").asString())).orElseThrow();
    }

    private static String answerBody(Move move) {
        if (move.isPlacement()) {
            return "{\"cell\": %d, \"digit\": %d}".formatted(index(move.getPosition()), move.getValue());
        }
        return "{\"eliminations\": [" + move.getEliminations().stream()
                .map(c -> "{\"cell\": %d, \"digit\": %d}".formatted(index(c.position()), c.value()))
                .collect(Collectors.joining(",")) + "]}";
    }

    private static int index(dev.noahheller.pidokuengine.BoardPosition p) {
        return p.getRow() * 9 + p.getCol();
    }

    private static int[] ints(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false).mapToInt(JsonNode::asInt).toArray();
    }

    private void makeSupporter(String uid) {
        practiceAs(uid);
        jdbc.update("UPDATE players SET supporter_since = now() WHERE firebase_uid = ?", uid);
    }

    /** Creates the player, as their first request would. */
    private void practiceAs(String uid) {
        assertThat(mvc.get().uri("/api/practice").with(player(uid)).exchange()).hasStatusOk();
    }

    @Test
    void listsEveryTechniqueAndTheFreeDrills() throws Exception {
        JsonNode practice = practice("alice");

        assertThat(practice.get("techniques")).hasSize(StrategyEnum.values().length);
        assertThat(technique(practice, "HIDDEN_SINGLE_BOX").get("drillsAvailable").asBoolean()).isTrue();
        assertThat(technique(practice, "NAKED_QUAD").get("drillsAvailable").asBoolean()).isFalse();
        assertThat(technique(practice, "NAKED_PAIR").get("lessonDone").asBoolean()).isFalse();
        assertThat(practice.get("freeDrills").asInt()).isEqualTo(PracticeService.FREE_DRILLS);
        assertThat(practice.get("drillsLeft").asInt()).isEqualTo(PracticeService.FREE_DRILLS);
        assertThat(practice.get("nextDrillAt").isNull()).isTrue();
    }

    @Test
    void startingAgainReturnsTheUnfinishedDrillWithoutUsingAnother() throws Exception {
        JsonNode first = body(start("alice", "HIDDEN_SINGLE_BOX"));
        assertThat(first.get("board")).hasSize(81);
        assertThat(first.get("notes")).hasSize(81);
        // A single is found from the digits alone, so its notes are just what the digits leave.
        assertThat(ints(first.get("notes")))
                .isEqualTo(SearchUtils.notesOf(SolverSearchState.from(RULES, Grids.toGrid(ints(first.get("board")), 9))));
        // Where to look: the box the single is in.
        assertThat(first.get("area")).hasSize(1);
        assertThat(first.get("area").get(0).get("type").asString()).isEqualTo("box");
        assertThat(first.get("drillsLeft").asInt()).isEqualTo(PracticeService.FREE_DRILLS - 1);
        assertThat(first.get("repeat").asBoolean()).isFalse();

        JsonNode again = body(start("alice", "HIDDEN_SINGLE_BOX"));
        assertThat(again.get("attemptId")).isEqualTo(first.get("attemptId"));
        assertThat(again.get("board")).isEqualTo(first.get("board"));
        assertThat(again.get("drillsLeft").asInt()).isEqualTo(PracticeService.FREE_DRILLS - 1);
    }

    @Test
    void freePlayersGetALimitedNumberOfDrillsPerDay() throws Exception {
        Instant firstStart = null;
        for (int i = 0; i < PracticeService.FREE_DRILLS; i++) {
            JsonNode drill = body(start("alice", "HIDDEN_SINGLE_BOX"));
            if (firstStart == null) {
                firstStart = jdbc.queryForObject("SELECT started_at FROM drill_attempts ORDER BY id LIMIT 1", java.sql.Timestamp.class).toInstant();
            }
            assertThat(reveal("alice", drill.get("attemptId").asLong())).hasStatusOk();
        }

        // The limit is on drills, whatever the technique.
        JsonNode limited = problem(start("alice", "NAKED_PAIR"), HttpStatus.TOO_MANY_REQUESTS);
        assertThat(limited.get("limit").asInt()).isEqualTo(PracticeService.FREE_DRILLS);
        assertThat(Instant.parse(limited.get("nextDrillAt").asString())).isEqualTo(firstStart.plus(PracticeService.WINDOW));
        JsonNode practice = practice("alice");
        assertThat(practice.get("drillsLeft").asInt()).isZero();
        assertThat(practice.get("nextDrillAt").isNull()).isFalse();

        // A day after the first start, one frees up.
        jdbc.update("UPDATE drill_attempts SET started_at = started_at - interval '25 hours' WHERE id = (SELECT min(id) FROM drill_attempts)");
        JsonNode next = body(start("alice", "NAKED_PAIR"));
        assertThat(next.get("drillsLeft").asInt()).isZero();
    }

    @Test
    void supportersAreNeverLimited() throws Exception {
        makeSupporter("alice");
        for (int i = 0; i < PracticeService.FREE_DRILLS + 2; i++) {
            JsonNode drill = body(start("alice", "HIDDEN_SINGLE_BOX"));
            assertThat(drill.has("drillsLeft") && !drill.get("drillsLeft").isNull()).isFalse();
            reveal("alice", drill.get("attemptId").asLong());
        }
        assertThat(practice("alice").get("drillsLeft").isNull()).isTrue();
    }

    @Test
    void unseenDrillsComeFirstThenTheOldestAgain() throws Exception {
        makeSupporter("alice");
        int stored = jdbc.queryForObject("SELECT count(*) FROM drills WHERE strategy = 'HIDDEN_SINGLE_BOX'", Integer.class);
        Set<Long> seen = new HashSet<>();
        for (int i = 0; i < stored; i++) {
            JsonNode drill = body(start("alice", "HIDDEN_SINGLE_BOX"));
            assertThat(drill.get("repeat").asBoolean()).isFalse();
            long attemptId = drill.get("attemptId").asLong();
            seen.add(jdbc.queryForObject("SELECT drill_id FROM drill_attempts WHERE id = ?", Long.class, attemptId));
            reveal("alice", attemptId);
        }
        assertThat(seen).hasSize(stored);

        JsonNode again = body(start("alice", "HIDDEN_SINGLE_BOX"));
        assertThat(again.get("repeat").asBoolean()).isTrue();
        long drillId = jdbc.queryForObject("SELECT drill_id FROM drill_attempts WHERE id = ?", Long.class, again.get("attemptId").asLong());
        long oldest = jdbc.queryForObject("SELECT drill_id FROM drill_attempts ORDER BY id LIMIT 1", Long.class);
        assertThat(drillId).isEqualTo(oldest);
    }

    @Test
    void theTechniquesMoveIsCorrectAndFinishesTheDrill() throws Exception {
        for (String strategy : new String[]{"HIDDEN_SINGLE_BOX", "NAKED_PAIR"}) {
            JsonNode drill = body(start("alice", strategy));
            long id = drill.get("attemptId").asLong();
            JsonNode result = body(answer("alice", id, answerBody(modelMove(drill))));

            assertThat(result.get("verdict").asString()).isEqualTo("CORRECT");
            assertThat(result.get("explanation").get("strategy").asString()).isEqualTo(strategy);
            assertThat(result.get("explanation").get("text").asString()).isNotEmpty();
            assertThat(answer("alice", id, answerBody(modelMove(drill)))).hasStatus(HttpStatus.CONFLICT);

            JsonNode progress = technique(practice("alice"), strategy);
            assertThat(progress.get("drillsTried").asInt()).isOne();
            assertThat(progress.get("drillsSolved").asInt()).isOne();
            assertThat(progress.get("firstTry").asInt()).isOne();
        }
    }

    @Test
    void aHintIsRecordedOnceAndASolveAfterItIsntFirstTry() throws Exception {
        JsonNode drill = body(start("alice", "HIDDEN_SINGLE_BOX"));
        long id = drill.get("attemptId").asLong();
        assertThat(drill.get("hintsUsed").asInt()).isZero();

        JsonNode first = body(hint("alice", id, 1));
        assertThat(first.get("hintsUsed").asInt()).isOne();
        assertThat(first.get("explanation").get("strategy").asString()).isEqualTo("HIDDEN_SINGLE_BOX");
        assertThat(body(hint("alice", id, 2)).get("hintsUsed").asInt()).isEqualTo(2);
        // Asking for one already seen (after a reload, say) doesn't go back or count again.
        assertThat(body(hint("alice", id, 1)).get("hintsUsed").asInt()).isEqualTo(2);
        // Picked up again, the drill knows its hints.
        assertThat(body(start("alice", "HIDDEN_SINGLE_BOX")).get("hintsUsed").asInt()).isEqualTo(2);

        problem(hint("alice", id, 0), HttpStatus.BAD_REQUEST);
        problem(hint("alice", id, PracticeService.HINTS + 1), HttpStatus.BAD_REQUEST);
        problem(hint("bob", id, 1), HttpStatus.NOT_FOUND);

        assertThat(body(answer("alice", id, answerBody(modelMove(drill)))).get("verdict").asString()).isEqualTo("CORRECT");
        JsonNode technique = technique(practice("alice"), "HIDDEN_SINGLE_BOX");
        assertThat(technique.get("drillsSolved").asInt()).isOne();
        assertThat(technique.get("firstTry").asInt()).isZero();
        problem(hint("alice", id, 1), HttpStatus.CONFLICT);
    }

    @Test
    void wrongAnswersCountButDontFinishTheDrill() throws Exception {
        JsonNode drill = body(start("alice", "NAKED_PAIR"));
        long id = drill.get("attemptId").asLong();
        Move model = modelMove(drill);

        // Removing a cell's own answer is wrong.
        Move.Candidate cleared = model.getEliminations().getFirst();
        int cell = index(cleared.position());
        JsonNode wrong = body(answer("alice", id, "{\"eliminations\": [{\"cell\": %d, \"digit\": %d}]}".formatted(cell, SOLUTION[cell])));
        assertThat(wrong.get("verdict").asString()).isEqualTo("WRONG");
        assertThat(wrong.get("wrongTries").asInt()).isOne();
        assertThat(wrong.has("explanation")).isFalse();

        // The right digit somewhere isn't a naked pair: no single is open on this board.
        JsonNode other = body(answer("alice", id, "{\"cell\": %d, \"digit\": %d}".formatted(cell, SOLUTION[cell])));
        assertThat(other.get("verdict").asString()).isEqualTo("NOT_THIS_TECHNIQUE");
        assertThat(other.get("wrongTries").asInt()).isEqualTo(2);

        assertThat(body(answer("alice", id, answerBody(model))).get("verdict").asString()).isEqualTo("CORRECT");
        JsonNode progress = technique(practice("alice"), "NAKED_PAIR");
        assertThat(progress.get("drillsSolved").asInt()).isOne();
        assertThat(progress.get("firstTry").asInt()).isZero();
    }

    @Test
    void givingUpShowsTheMoveAndCountsAsTriedNotSolved() throws Exception {
        JsonNode drill = body(start("alice", "INTERSECTION_REMOVAL"));
        JsonNode revealed = body(reveal("alice", drill.get("attemptId").asLong()));

        assertThat(revealed.get("verdict").asString()).isEqualTo("REVEALED");
        assertThat(revealed.get("explanation").get("eliminations")).isNotEmpty();
        JsonNode progress = technique(practice("alice"), "INTERSECTION_REMOVAL");
        assertThat(progress.get("drillsTried").asInt()).isOne();
        assertThat(progress.get("drillsSolved").asInt()).isZero();
    }

    @Test
    void badRequestsAreRejected() throws Exception {
        long id = body(start("alice", "HIDDEN_SINGLE_BOX")).get("attemptId").asLong();

        assertThat(startWithoutLesson("alice", "GUESSING")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(start("alice", "NAKED_QUAD")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(answer("alice", id, "{\"cell\": 0, \"digit\": 1, \"eliminations\": []}")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(answer("alice", id, "{\"cell\": 0}")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(answer("alice", id, "{\"cell\": 81, \"digit\": 1}")).hasStatus(HttpStatus.BAD_REQUEST);
        // 7 and 8 aren't Pidoku digits: rejected, not counted as a wrong try.
        assertThat(answer("alice", id, "{\"cell\": 0, \"digit\": 7}")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(answer("alice", id, "{\"cell\": 0, \"digit\": 0}")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(jdbc.queryForObject("SELECT wrong_tries FROM drill_attempts WHERE id = ?", Integer.class, id)).isZero();
        assertThat(answer("alice", id, "{\"eliminations\": []}")).hasStatus(HttpStatus.BAD_REQUEST);
        // Another player's drill doesn't exist for them.
        assertThat(answer("bob", id, "{\"cell\": 0, \"digit\": 1}")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(reveal("bob", id)).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(mvc.get().uri("/api/practice").exchange()).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void drillsOpenOnceTheLessonIsDoneEvenForSupporters() throws Exception {
        makeSupporter("alice");
        assertThat(problem(startWithoutLesson("alice", "NAKED_PAIR"), HttpStatus.FORBIDDEN).get("detail").asString())
                .contains("NAKED_PAIR lesson");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM drill_attempts", Integer.class)).isZero();
        // Another technique's lesson doesn't count.
        assertThat(mvc.put().uri("/api/practice/lessons/X_WING").with(player("alice")).exchange()).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(startWithoutLesson("alice", "NAKED_PAIR")).hasStatus(HttpStatus.FORBIDDEN);
        assertThat(start("alice", "NAKED_PAIR")).hasStatusOk();
    }

    @Test
    void lessonsAreMarkedDoneOnceAndNeverLimited() throws Exception {
        for (int i = 0; i < 2; i++) {
            assertThat(mvc.put().uri("/api/practice/lessons/NAKED_PAIR").with(player("alice")).exchange())
                    .hasStatus(HttpStatus.NO_CONTENT);
        }
        assertThat(mvc.put().uri("/api/practice/lessons/NOPE").with(player("alice")).exchange())
                .hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(technique(practice("alice"), "NAKED_PAIR").get("lessonDone").asBoolean()).isTrue();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM lesson_completions", Integer.class)).isOne();
    }

    @Test
    void comboLessonsAreListedForEveryoneButOnlySupportersGetThem() throws Exception {
        JsonNode free = practice("alice");
        assertThat(free.get("supporter").asBoolean()).isFalse();
        assertThat(StreamSupport.stream(free.get("combos").spliterator(), false).map(c -> c.get("strategy").asString()))
                .containsExactly("NAKED_PAIR", "INTERSECTION_REMOVAL", "HIDDEN_PAIR", "NAKED_TRIPLE", "HIDDEN_TRIPLE", "X_WING", "W_WING");
        assertThat(free.get("combos").get(5).get("tier").asString()).isEqualTo("HARD");
        assertThat(problem(mvc.get().uri("/api/practice/combos/X_WING").with(player("alice")).exchange(), HttpStatus.FORBIDDEN)
                .get("detail").asString()).contains("supporters");
        assertThat(mvc.put().uri("/api/practice/combos/X_WING").with(player("alice")).exchange()).hasStatus(HttpStatus.FORBIDDEN);

        makeSupporter("bob");
        JsonNode combo = body(mvc.get().uri("/api/practice/combos/X_WING").with(player("bob")).exchange());
        assertThat(combo.get("strategy").asString()).isEqualTo("X_WING");
        assertThat(combo.get("size").asInt()).isEqualTo(9);
        assertThat(combo.get("practice")).hasSize(3);
        // The X-Wing, then the single it leaves, on the same digits with its candidates gone.
        JsonNode example = combo.get("example");
        assertThat(example.get("first").get("strategy").asString()).isEqualTo("X_WING");
        assertThat(example.get("first").get("moves")).hasSize(1);
        assertThat(ints(example.get("then").get("board"))).isEqualTo(ints(example.get("first").get("board")));
        assertThat(example.get("then").get("moves").get(0).has("step")).isTrue();
        assertThat(mvc.get().uri("/api/practice/combos/NAKED_SINGLE").with(player("bob")).exchange()).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(mvc.get().uri("/api/practice/combos/NOPE").with(player("bob")).exchange()).hasStatus(HttpStatus.BAD_REQUEST);

        assertThat(mvc.put().uri("/api/practice/combos/X_WING").with(player("bob")).exchange()).hasStatus(HttpStatus.NO_CONTENT);
        JsonNode practice = practice("bob");
        assertThat(practice.get("supporter").asBoolean()).isTrue();
        assertThat(practice.get("combos").get(5).get("done").asBoolean()).isTrue();
        assertThat(practice.get("combos").get(0).get("done").asBoolean()).isFalse();
        // A combo isn't the technique's own lesson.
        assertThat(technique(practice, "X_WING").get("lessonDone").asBoolean()).isFalse();
    }

    /** Fills the attempt's drill in, so its technique has nothing left to do: as an engine change could leave it. */
    private void outdate(long attemptId) {
        jdbc.update("""
                UPDATE drills d SET board = p.solution, notes = ?
                FROM puzzles p, drill_attempts a
                WHERE a.id = ? AND d.id = a.drill_id AND p.id = d.puzzle_id
                """, String.join(",", Collections.nCopies(81, "0")), attemptId);
    }

    @Test
    void anUnfinishedDrillAnEngineChangeOutdatedIsGoneAndReplacedForFree() throws Exception {
        long id = body(start("alice", "HIDDEN_SINGLE_BOX")).get("attemptId").asLong();
        outdate(id);

        problem(hint("alice", id, 1), HttpStatus.GONE);
        problem(answer("alice", id, "{\"cell\": 0, \"digit\": 1}"), HttpStatus.GONE);
        assertThat(jdbc.queryForObject("SELECT wrong_tries + hints_used FROM drill_attempts WHERE id = ?", Integer.class, id)).isZero();

        // Starting the technique again drops it and hands out another, without using up a drill.
        JsonNode next = body(start("alice", "HIDDEN_SINGLE_BOX"));
        assertThat(next.get("attemptId").asLong()).isNotEqualTo(id);
        assertThat(next.get("repeat").asBoolean()).isFalse();
        assertThat(next.get("drillsLeft").asInt()).isEqualTo(PracticeService.FREE_DRILLS - 1);
        modelMove(next);
    }

    @Test
    void aDrillOfATechniqueTheEngineNoLongerHasCanOnlyBeGivenUp() throws Exception {
        long id = body(start("alice", "NAKED_PAIR")).get("attemptId").asLong();
        jdbc.update("UPDATE drill_attempts SET strategy = 'RETIRED_TECHNIQUE' WHERE id = ?", id);

        problem(hint("alice", id, 1), HttpStatus.GONE);
        problem(answer("alice", id, "{\"cell\": 0, \"digit\": 1}"), HttpStatus.GONE);
        JsonNode revealed = body(reveal("alice", id));
        assertThat(revealed.get("verdict").asString()).isEqualTo("REVEALED");
        assertThat(revealed.hasNonNull("explanation")).isFalse();
        assertThat(practice("alice").get("techniques")).hasSize(StrategyEnum.values().length);
    }

    @Test
    void afterAnEngineChangeTheRefillerRecutsKeepingWhatStillMatchesAndRetiringTriedDrills() throws Exception {
        long total = jdbc.queryForObject("SELECT count(*) FROM drills", Long.class);
        long tried = body(start("alice", "HIDDEN_SINGLE_BOX")).get("attemptId").asLong();
        long triedDrill = jdbc.queryForObject("SELECT drill_id FROM drill_attempts WHERE id = ?", Long.class, tried);
        long untriedDrill = jdbc.queryForObject("SELECT min(id) FROM drills WHERE id <> ?", Long.class, triedDrill);
        jdbc.update("UPDATE drills SET engine_version = 'older'");
        // Two drills the current engine wouldn't cut: one alice has tried, one nobody has.
        outdate(tried);
        jdbc.update("UPDATE drills d SET board = p.solution FROM puzzles p WHERE d.id = ? AND p.id = d.puzzle_id", untriedDrill);

        // The untried one is deleted and cut again; the tried one is retired, and its step stays taken.
        assertThat(drillRefiller.refill()).isOne();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM drills WHERE id = ?", Long.class, untriedDrill)).isZero();
        assertThat(jdbc.queryForObject("SELECT retired_at IS NOT NULL FROM drills WHERE id = ?", Boolean.class, triedDrill)).isTrue();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM drills", Long.class)).isEqualTo(total);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM drills WHERE retired_at IS NULL AND engine_version <> 'older'", Long.class)).isEqualTo(total - 1);
        assertThat(drillRefiller.refill()).isZero();

        // A retired drill isn't handed out again, even once every other one has been seen.
        makeSupporter("bob");
        Set<Long> handedOut = new HashSet<>();
        for (int i = 0; i < 5; i++) {
            long attempt = body(start("bob", "HIDDEN_SINGLE_BOX")).get("attemptId").asLong();
            handedOut.add(jdbc.queryForObject("SELECT drill_id FROM drill_attempts WHERE id = ?", Long.class, attempt));
            assertThat(reveal("bob", attempt)).hasStatusOk();
        }
        assertThat(handedOut).doesNotContain(triedDrill);
    }

    @Test
    void theRefillerOnlyCutsNewPuzzlesAndKeepsAFewOfEachTechnique() {
        assertThat(drillRefiller.refill()).isZero();
        Integer most = jdbc.queryForObject(
                "SELECT max(n) FROM (SELECT count(*) AS n FROM drills GROUP BY puzzle_id, strategy) c", Integer.class);
        assertThat(most).isEqualTo(DrillRefiller.PER_STRATEGY);
        // Every stored drill still needs its technique on its own board and notes.
        jdbc.query("SELECT strategy, board, notes FROM drills", rs -> {
            var state = Drill.state(RULES, Grids.toGrid(Grids.toCells(rs.getString("board")), 9),
                    NoteMasks.decode(rs.getString("notes")));
            assertThat(dev.noahheller.pidokuengine.solving.HumanPidokuSolver.nextMove(state).orElseThrow().strategy().name())
                    .isEqualTo(rs.getString("strategy"));
        });
    }
}
