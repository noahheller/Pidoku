package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.OverlappingRequests;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.Arrays;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class AttemptControllerTest extends IntegrationTest {

    private static final String SOLVED = Arrays.toString(Grids.toCells(TestPuzzles.SOLUTION));
    private static final String UNSOLVED = Arrays.toString(Grids.toCells(TestPuzzles.GIVENS));

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    Puzzle puzzle;

    @BeforeEach
    void storePuzzle() {
        puzzle = puzzleService.store(TestPuzzles.generated(Difficulty.MEDIUM), PuzzleSource.POOL);
    }

    private MvcTestResult start(String uid, long puzzleId) {
        return mvc.post().uri("/api/attempts").with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"puzzleId\": %d}".formatted(puzzleId))
                .exchange();
    }

    /** Starts an attempt and returns its id. */
    private long started(String uid) {
        start(uid, puzzle.getId());
        return jdbc.queryForObject("""
                SELECT a.id FROM attempts a JOIN players p ON p.id = a.player_id
                WHERE p.firebase_uid = ? AND a.completed_at IS NULL
                """, Long.class, uid);
    }

    private MvcTestResult complete(String uid, long attemptId, String grid, int mistakes) {
        return mvc.post().uri("/api/attempts/{id}/complete", attemptId).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"grid\": %s, \"mistakes\": %d}".formatted(grid, mistakes))
                .exchange();
    }

    private MvcTestResult complete(String uid, long attemptId, String extraJson) {
        return mvc.post().uri("/api/attempts/{id}/complete", attemptId).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"grid\": %s, \"mistakes\": 0, %s}".formatted(SOLVED, extraJson))
                .exchange();
    }

    private int attemptCount() {
        return jdbc.queryForObject("SELECT count(*) FROM attempts", Integer.class);
    }

    @Nested
    class Start {

        @Test
        void startsAnUnfinishedAttempt() {
            var json = assertThat(start("alice", puzzle.getId())).hasStatusOk().bodyJson();

            json.extractingPath("$.puzzleId").asNumber().isEqualTo(puzzle.getId().intValue());
            json.extractingPath("$.startedAt").asString().isNotEmpty();
            json.extractingPath("$.completedAt").isNull();
            json.extractingPath("$.elapsedMs").isNull();
        }

        @Test
        void startingAgainContinuesTheSameAttempt() {
            long first = started("alice");
            String firstStartedAt = jdbc.queryForObject("SELECT started_at::text FROM attempts", String.class);

            assertThat(start("alice", puzzle.getId())).hasStatusOk()
                    .bodyJson().extractingPath("$.id").asNumber().isEqualTo((int) first);
            assertThat(attemptCount()).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT started_at::text FROM attempts", String.class))
                    .isEqualTo(firstStartedAt);
        }

        @Test
        void restartingStartsTheSameAttemptsClockAgain() {
            long first = started("alice");
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '90 seconds'");

            assertThat(mvc.post().uri("/api/attempts").with(player("alice"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(puzzle.getId())))
                    .hasStatusOk()
                    .bodyJson().extractingPath("$.id").asNumber().isEqualTo((int) first);

            assertThat(attemptCount()).isEqualTo(1);
            assertThat(jdbc.queryForObject(
                    "SELECT started_at > now() - interval '60 seconds' FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void restartingADailyKeepsItsClockRunning() {
            Puzzle daily = puzzleService.store(TestPuzzles.generated(Difficulty.MEDIUM, 7), PuzzleSource.DAILY);
            start("alice", daily.getId());
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '90 seconds'");

            assertThat(mvc.post().uri("/api/attempts").with(player("alice"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(daily.getId())))
                    .hasStatusOk();

            assertThat(jdbc.queryForObject(
                    "SELECT started_at < now() - interval '80 seconds' FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void restartingWithNoUnfinishedAttemptJustStartsOne() {
            assertThat(mvc.post().uri("/api/attempts").with(player("alice"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(puzzle.getId())))
                    .hasStatusOk();

            assertThat(attemptCount()).isEqualTo(1);
        }

        @Test
        void eachPlayerHasTheirOwnAttempt() {
            started("alice");
            started("bob");

            assertThat(attemptCount()).isEqualTo(2);
        }

        @Test
        void aSolvedPuzzleCanBeStartedAgain() {
            long first = started("alice");
            complete("alice", first, SOLVED, 0);

            assertThat(started("alice")).isNotEqualTo(first);
            assertThat(attemptCount()).isEqualTo(2);
        }

        @Test
        void unknownPuzzleIsNotFound() {
            assertThat(start("alice", 999_999)).hasStatus(HttpStatus.NOT_FOUND);
            assertThat(attemptCount()).isZero();
        }

        @Test
        void missingPuzzleIdIsABadRequest() {
            assertThat(mvc.post().uri("/api/attempts").with(player("alice"))
                    .contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .hasStatus(HttpStatus.BAD_REQUEST);
        }

        @Test
        void needsAToken() {
            assertThat(mvc.post().uri("/api/attempts")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d}".formatted(puzzle.getId())))
                    .hasStatus(HttpStatus.UNAUTHORIZED);
            assertThat(attemptCount()).isZero();
        }
    }

    @Nested
    class Complete {

        @Test
        void recordsTheTimeSinceTheAttemptStarted() {
            long id = started("alice");
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '90 seconds'");

            var json = assertThat(complete("alice", id, SOLVED, 3)).hasStatusOk().bodyJson();

            json.extractingPath("$.completedAt").asString().isNotEmpty();
            json.extractingPath("$.mistakes").asNumber().isEqualTo(3);
            // Measured by the server: 90 s plus however long the test took.
            json.extractingPath("$.elapsedMs").asNumber()
                    .satisfies(ms -> assertThat(ms.longValue()).isBetween(90_000L, 150_000L));
        }

        @Test
        void aCompletionSentRightAwayIsNotLate() {
            long id = started("alice");

            var json = assertThat(complete("alice", id, SOLVED, 0)).hasStatusOk().bodyJson();

            json.extractingPath("$.late").isEqualTo(false);
            json.extractingPath("$.activeMs").isNull();
        }

        @Test
        void recordsTheClientsActiveTime() {
            long id = started("alice");
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '90 seconds'");

            assertThat(complete("alice", id, "\"activeMs\": 61000")).hasStatusOk()
                    .bodyJson().extractingPath("$.activeMs").asNumber().isEqualTo(61000);
            assertThat(jdbc.queryForObject("SELECT active_ms FROM attempts", Long.class)).isEqualTo(61_000L);
        }

        @Test
        void activeTimeIsCappedAtTheTimeSinceTheStart() {
            long id = started("alice");
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '90 seconds'");

            var json = assertThat(complete("alice", id, "\"activeMs\": 3600000")).hasStatusOk().bodyJson();

            // No more than the 90 s the server saw pass, plus however long the test took.
            json.extractingPath("$.activeMs").asNumber()
                    .satisfies(ms -> assertThat(ms.longValue()).isBetween(90_000L, 150_000L));
            assertThat(jdbc.queryForObject("SELECT active_ms = elapsed_ms FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void aLateCompletionTakesTheDelayOffTheTime() {
            long id = started("alice");
            jdbc.update("UPDATE attempts SET started_at = started_at - interval '10 minutes'");

            var json = assertThat(complete("alice", id, "\"lateByMs\": 240000")).hasStatusOk().bodyJson();

            json.extractingPath("$.late").isEqualTo(true);
            // 10 minutes since the start, less the 4 sent late, plus however long the test took.
            json.extractingPath("$.elapsedMs").asNumber()
                    .satisfies(ms -> assertThat(ms.longValue()).isBetween(360_000L, 420_000L));
            assertThat(jdbc.queryForObject(
                    "SELECT completed_at BETWEEN now() - interval '5 minutes' AND now() - interval '3 minutes' FROM attempts",
                    Boolean.class)).isTrue();
        }

        @Test
        void aDelayLongerThanTheAttemptRecordsZeroNotANegativeTime() {
            long id = started("alice");

            var json = assertThat(complete("alice", id, "\"lateByMs\": 86400000")).hasStatusOk().bodyJson();

            json.extractingPath("$.elapsedMs").asNumber().isEqualTo(0);
            assertThat(jdbc.queryForObject("SELECT completed_at = started_at FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void negativeActiveOrLateTimesAreABadRequest() {
            long id = started("alice");

            assertThat(complete("alice", id, "\"activeMs\": -1")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(complete("alice", id, "\"lateByMs\": -1")).hasStatus(HttpStatus.BAD_REQUEST);
        }

        @Test
        void aWrongGridIsRejectedAndTheAttemptStaysOpen() {
            long id = started("alice");

            assertThat(complete("alice", id, UNSOLVED, 0)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
            assertThat(complete("alice", id, "[1, 2, 3]", 0)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
            assertThat(jdbc.queryForObject("SELECT completed_at IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void completingTwiceKeepsTheFirstResult() {
            long id = started("alice");
            complete("alice", id, SOLVED, 1);
            String firstCompletedAt = jdbc.queryForObject("SELECT completed_at::text FROM attempts", String.class);

            assertThat(complete("alice", id, SOLVED, 7)).hasStatusOk()
                    .bodyJson().extractingPath("$.mistakes").asNumber().isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT completed_at::text FROM attempts", String.class))
                    .isEqualTo(firstCompletedAt);
        }

        @Test
        void anotherPlayersAttemptIsNotFound() {
            long id = started("alice");

            assertThat(complete("bob", id, SOLVED, 0)).hasStatus(HttpStatus.NOT_FOUND);
            assertThat(jdbc.queryForObject("SELECT completed_at IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void unknownAttemptIsNotFound() {
            assertThat(complete("alice", 999_999, SOLVED, 0)).hasStatus(HttpStatus.NOT_FOUND);
        }

        @Test
        void negativeMistakesAreABadRequest() {
            long id = started("alice");

            assertThat(complete("alice", id, SOLVED, -1)).hasStatus(HttpStatus.BAD_REQUEST);
        }

        @Test
        void moreMistakesThanAnyoneCouldMakeAreABadRequest() {
            // Their penalty grows with the square, and would overflow attempts.penalty_ms.
            long id = started("alice");

            assertThat(complete("alice", id, SOLVED, Integer.MAX_VALUE)).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(saveProgress("alice", id, progressJson(Integer.MAX_VALUE, 1000, false))).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(complete("alice", id, SOLVED, 500)).hasStatusOk();
        }

        @Test
        void needsAToken() {
            long id = started("alice");

            assertThat(mvc.post().uri("/api/attempts/{id}/complete", id)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"grid\": %s, \"mistakes\": 0}".formatted(SOLVED)))
                    .hasStatus(HttpStatus.UNAUTHORIZED);
        }
    }

    /** The same player on two devices: a restart arrives while a completion is being recorded. */
    @Nested
    class RestartDuringACompletion {

        @Autowired
        PlatformTransactionManager transactionManager;

        private MvcTestResult restart(String uid, long puzzleId) {
            return mvc.post().uri("/api/attempts").with(player(uid))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(puzzleId))
                    .exchange();
        }

        private MvcTestResult restartWhileCompleting(long puzzleId, long attemptId) throws Exception {
            return new OverlappingRequests(jdbc, transactionManager).run(
                    () -> assertThat(complete("alice", attemptId, SOLVED, 2)).hasStatusOk(),
                    () -> restart("alice", puzzleId));
        }

        private void assertSolveKeptAndNewAttemptOpen(long solvedId) {
            assertThat(jdbc.queryForObject("SELECT completed_at IS NOT NULL AND mistakes = 2 FROM attempts WHERE id = ?",
                    Boolean.class, solvedId)).as("the solve is still there").isTrue();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM attempts WHERE completed_at IS NULL AND id <> ?",
                    Integer.class, solvedId)).as("and a new attempt is open").isOne();
        }

        @Test
        void keepsTheSolveAndStartsANewAttempt() throws Exception {
            long id = started("alice");

            assertThat(restartWhileCompleting(puzzle.getId(), id)).hasStatusOk();

            assertSolveKeptAndNewAttemptOpen(id);
        }

        @Test
        void keepsADailysSolveToo() throws Exception {
            jdbc.update("UPDATE puzzles SET source = 'DAILY'");
            long id = started("alice");
            // A hint being shown, which restarting a daily forgets.
            jdbc.update("UPDATE attempts SET last_hint = '{\"key\": \"NAKED_SINGLE:1=2\", \"step\": 1, \"eliminations\": []}'");

            assertThat(restartWhileCompleting(puzzle.getId(), id)).hasStatusOk();

            assertSolveKeptAndNewAttemptOpen(id);
        }
    }

    /** A board: the givens with the first empty cell filled in, and a note penciled in the next. */
    private static String progressJson(int mistakes, long activeMs, boolean autoNotes) {
        int[] values = Grids.toCells(TestPuzzles.GIVENS);
        int[] notes = new int[values.length];
        int first = -1;
        for (int i = 0; i < values.length; i++) {
            if (values[i] != 0) continue;
            if (first < 0) {
                first = i;
                values[i] = Grids.toCells(TestPuzzles.SOLUTION)[i];
            } else {
                notes[i] = (1 << 1) | (1 << 5);
                break;
            }
        }
        return "{\"values\": %s, \"notes\": %s, \"mistakes\": %d, \"activeMs\": %d, \"autoNotesUsed\": %b}"
                .formatted(Arrays.toString(values), Arrays.toString(notes), mistakes, activeMs, autoNotes);
    }

    private MvcTestResult saveProgress(String uid, long attemptId, String json) {
        return mvc.put().uri("/api/attempts/{id}/progress", attemptId).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
    }

    @Nested
    class Progress {

        @Test
        void startingAgainHandsBackTheSavedBoard() {
            long id = started("alice");

            assertThat(saveProgress("alice", id, progressJson(2, 45_000, false))).hasStatus(HttpStatus.NO_CONTENT);

            var json = assertThat(start("alice", puzzle.getId())).hasStatusOk().bodyJson();
            json.extractingPath("$.progress.mistakes").asNumber().isEqualTo(2);
            json.extractingPath("$.progress.activeMs").asNumber().isEqualTo(45_000);
            json.extractingPath("$.progress.values").asArray().hasSize(81);
            json.extractingPath("$.progress.notes").asArray().contains(34);
            json.extractingPath("$.progressUpdatedAt").asString().isNotEmpty();
        }

        @Test
        void anAttemptWithNothingSavedHasNoProgress() {
            var json = assertThat(start("alice", puzzle.getId())).hasStatusOk().bodyJson();
            json.extractingPath("$.progress").isNull();
            json.extractingPath("$.progressUpdatedAt").isNull();
        }

        @Test
        void theLatestSaveWins() {
            long id = started("alice");
            saveProgress("alice", id, progressJson(1, 10_000, false));
            saveProgress("alice", id, progressJson(4, 20_000, false));

            assertThat(jdbc.queryForObject("SELECT (progress ->> 'activeMs')::bigint FROM attempts", Long.class)).isEqualTo(20_000L);
        }

        @Test
        void autoNotesOnceUsedStayUsed() {
            long id = started("alice");
            saveProgress("alice", id, progressJson(0, 10_000, true));
            saveProgress("alice", id, progressJson(0, 20_000, false));
            complete("alice", id, SOLVED, 0);

            assertThat(jdbc.queryForObject("SELECT auto_notes_used FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void aCompletionCanSayAutoNotesWereUsed() {
            long id = started("alice");

            assertThat(complete("alice", id, "\"autoNotesUsed\": true")).hasStatusOk()
                    .bodyJson().extractingPath("$.autoNotesUsed").isEqualTo(true);
        }

        @Test
        void restartingClearsTheSavedBoard() {
            long id = started("alice");
            saveProgress("alice", id, progressJson(0, 10_000, false));

            mvc.post().uri("/api/attempts").with(player("alice")).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(puzzle.getId())).exchange();

            assertThat(jdbc.queryForObject("SELECT progress IS NULL AND progress_updated_at IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void solvingClearsTheSavedBoard() {
            long id = started("alice");
            saveProgress("alice", id, progressJson(0, 10_000, false));
            complete("alice", id, SOLVED, 0);

            assertThat(jdbc.queryForObject("SELECT progress IS NULL AND progress_updated_at IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void aSaveAfterTheSolveChangesNothing() {
            long id = started("alice");
            complete("alice", id, SOLVED, 0);

            assertThat(saveProgress("alice", id, progressJson(9, 99_000, false))).hasStatus(HttpStatus.NO_CONTENT);
            assertThat(jdbc.queryForObject("SELECT progress IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void aBoardThatDoesntFitThePuzzleIsABadRequest() {
            long id = started("alice");
            int[] changedGiven = Grids.toCells(TestPuzzles.GIVENS);
            changedGiven[0] = changedGiven[0] == 3 ? 4 : 3;

            assertThat(saveProgress("alice", id, "{\"values\": [1, 2], \"notes\": [0, 0], \"mistakes\": 0, \"activeMs\": 0}"))
                    .hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(saveProgress("alice", id, "{\"values\": %s, \"notes\": %s, \"mistakes\": 0, \"activeMs\": 0}"
                    .formatted(Arrays.toString(changedGiven), Arrays.toString(new int[81])))).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(jdbc.queryForObject("SELECT progress IS NULL FROM attempts", Boolean.class)).isTrue();
        }

        @Test
        void anotherPlayersAttemptIsNotFound() {
            long id = started("alice");

            assertThat(saveProgress("bob", id, progressJson(0, 0, false))).hasStatus(HttpStatus.NOT_FOUND);
        }

        @Test
        void needsAToken() {
            long id = started("alice");

            assertThat(mvc.put().uri("/api/attempts/{id}/progress", id).contentType(MediaType.APPLICATION_JSON)
                    .content(progressJson(0, 0, false))).hasStatus(HttpStatus.UNAUTHORIZED);
        }
    }
}
