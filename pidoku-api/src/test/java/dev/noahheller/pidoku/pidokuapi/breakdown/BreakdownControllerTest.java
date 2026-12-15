package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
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
import java.util.Arrays;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class BreakdownControllerTest extends IntegrationTest {

    private static final int[] GIVENS = Grids.toCells(TestPuzzles.GIVENS);
    private static final int[] SOLUTION = Grids.toCells(TestPuzzles.SOLUTION);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    Puzzle puzzle;

    @BeforeEach
    void storePuzzle() {
        puzzle = puzzleService.store(TestPuzzles.generated(Difficulty.MEDIUM), PuzzleSource.POOL);
    }

    private long start(String uid) {
        assertThat(mvc.post().uri("/api/attempts").with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"puzzleId\": %d}".formatted(puzzle.getId()))
                .exchange()).hasStatusOk();
        return jdbc.queryForObject("""
                SELECT a.id FROM attempts a JOIN players p ON p.id = a.player_id
                WHERE p.firebase_uid = ? AND a.completed_at IS NULL AND a.puzzle_id = ?
                """, Long.class, uid, puzzle.getId());
    }

    private void solve(String uid) {
        long id = start(uid);
        assertThat(mvc.post().uri("/api/attempts/{id}/complete", id).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"grid\": %s, \"mistakes\": 0}".formatted(Arrays.toString(SOLUTION)))
                .exchange()).hasStatusOk();
    }

    private void makeSupporter(String uid) {
        jdbc.update("UPDATE players SET supporter_since = now() WHERE firebase_uid = ?", uid);
    }

    private MvcTestResult breakdown(String uid) {
        return mvc.get().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).with(player(uid)).exchange();
    }

    private static JsonNode body(MvcTestResult result) throws Exception {
        assertThat(result).hasStatusOk();
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    void needsSignIn() {
        assertThat(mvc.get().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).exchange())
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void unknownShareCodeIsNotFound() {
        assertThat(mvc.get().uri("/api/puzzles/{code}/breakdown", "ZZZZZZZZ").with(player("alice")).exchange())
                .hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void onlyAfterSolvingIt() {
        assertThat(breakdown("alice")).hasStatus(HttpStatus.FORBIDDEN);
        start("alice");
        assertThat(breakdown("alice")).hasStatus(HttpStatus.FORBIDDEN);
        makeSupporter("alice");
        assertThat(breakdown("alice")).as("supporters too").hasStatus(HttpStatus.FORBIDDEN);
    }

    @Test
    void theSummaryIsForEveryoneWhoSolvedIt() throws Exception {
        solve("alice");
        MvcTestResult result = breakdown("alice");
        assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store");
        JsonNode breakdown = body(result);

        assertThat(breakdown.get("supporter").asBoolean()).isFalse();
        assertThat(breakdown.get("steps").isNull()).isTrue();
        assertThat(breakdown.get("shareCode").asString()).isEqualTo(puzzle.getShareCode());
        assertThat(breakdown.get("hardestStrategy").asString()).isEqualTo("INTERSECTION_REMOVAL");
        int counted = 0;
        for (JsonNode technique : breakdown.get("techniques")) {
            assertThat(technique.get("count").asInt()).isPositive();
            counted += technique.get("count").asInt();
        }
        assertThat(counted).isEqualTo(breakdown.get("stepCount").asInt());
        assertThat(breakdown.get("hardestStep").asInt()).isBetween(0, counted - 1);
    }

    @Test
    void supportersGetEveryStepAndFollowingThemSolvesThePuzzle() throws Exception {
        solve("alice");
        makeSupporter("alice");
        JsonNode breakdown = body(breakdown("alice"));

        assertThat(breakdown.get("supporter").asBoolean()).isTrue();
        JsonNode steps = breakdown.get("steps");
        assertThat(steps.size()).isEqualTo(breakdown.get("stepCount").asInt());
        int[] board = GIVENS.clone();
        int keySteps = 0;
        for (JsonNode step : steps) {
            assertThat(step.get("text").asString()).isNotBlank();
            if (step.get("key").asBoolean()) keySteps++;
            if (step.get("cell").isNull()) {
                assertThat(step.get("eliminations").isEmpty()).isFalse();
                assertThat(step.get("notes").size()).isEqualTo(81);
            } else {
                int cell = step.get("cell").asInt();
                assertThat(board[cell]).isZero();
                board[cell] = step.get("digit").asInt();
            }
        }
        assertThat(board).isEqualTo(SOLUTION);
        assertThat(keySteps).isBetween(1, steps.size() - 1);
        assertThat(steps.get(breakdown.get("hardestStep").asInt()).get("key").asBoolean()).isTrue();
    }
}
