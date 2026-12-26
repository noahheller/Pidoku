package dev.noahheller.pidoku.pidokuapi.party;

import com.jayway.jsonpath.JsonPath;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.googlePlayer;
import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class PartyControllerTest extends IntegrationTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    @Autowired
    PlatformTransactionManager transactionManager;

    Puzzle easy1;
    Puzzle easy2;
    Puzzle hard;

    /** Every test puzzle has this solution (see TestPuzzles). */
    static final int[] SOLUTION = TestPuzzles.SOLUTION.chars().map(c -> c - '0').toArray();
    static final int[] GIVENS = TestPuzzles.GIVENS.chars().map(c -> c - '0').toArray();

    @BeforeEach
    void pool() {
        easy1 = puzzleService.store(TestPuzzles.generated(Difficulty.EASY, 1), PuzzleSource.POOL);
        easy2 = puzzleService.store(TestPuzzles.generated(Difficulty.EASY, 2), PuzzleSource.POOL);
        hard = puzzleService.store(TestPuzzles.generated(Difficulty.HARD, 3), PuzzleSource.POOL);
    }

    private static RequestPostProcessor google(String uid) {
        return googlePlayer(uid, null);
    }

    private static String json(MvcTestResult result) {
        try {
            return result.getResponse().getContentAsString();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static <T> T read(MvcTestResult result, String path) {
        return JsonPath.read(json(result), path);
    }

    private MvcTestResult create(RequestPostProcessor as, String mode, String... difficulties) {
        String list = String.join(", ", Arrays.stream(difficulties).map(d -> "\"" + d + "\"").toList());
        return mvc.post().uri("/api/parties").with(as).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\": \"%s\", \"difficulties\": [%s]}".formatted(mode, list)).exchange();
    }

    /** A party hosted by a Google player, returning its code. */
    private String party(String host, String mode, String... difficulties) {
        MvcTestResult result = create(google(host), mode, difficulties);
        assertThat(result).hasStatus(HttpStatus.CREATED);
        return read(result, "$.code");
    }

    private MvcTestResult state(RequestPostProcessor as, String code) {
        return mvc.get().uri("/api/parties/{code}", code).with(as).exchange();
    }

    private MvcTestResult join(RequestPostProcessor as, String code) {
        return mvc.post().uri("/api/parties/{code}/join", code).with(as).exchange();
    }

    private MvcTestResult leave(RequestPostProcessor as, String code) {
        return mvc.post().uri("/api/parties/{code}/leave", code).with(as).exchange();
    }

    private MvcTestResult start(RequestPostProcessor as, String code) {
        return mvc.post().uri("/api/parties/{code}/start", code).with(as).exchange();
    }

    /** Skips the countdown. */
    private void begin(String code) {
        jdbc.update("UPDATE parties SET starts_at = now() - interval '1 second', started_at = now() - interval '6 seconds' WHERE code = ?", code);
    }

    /** A started party of host and bob, past its countdown. */
    private String started(String mode, String... difficulties) {
        String code = party("host", mode, difficulties);
        assertThat(join(player("bob"), code)).hasStatusOk();
        assertThat(start(google("host"), code)).hasStatusOk();
        begin(code);
        return code;
    }

    private MvcTestResult racePuzzle(RequestPostProcessor as, String code, int position) {
        return mvc.get().uri("/api/parties/{code}/puzzles/{position}", code, position).with(as).exchange();
    }

    private MvcTestResult complete(RequestPostProcessor as, long attemptId, int mistakes, String extra) {
        return mvc.post().uri("/api/attempts/{id}/complete", attemptId).with(as).contentType(MediaType.APPLICATION_JSON)
                .content("{\"grid\": %s, \"mistakes\": %d%s}".formatted(Arrays.toString(SOLUTION), mistakes, extra)).exchange();
    }

    /** Solves the race puzzle at the position, with that many mistakes. */
    private void solve(RequestPostProcessor as, String code, int position, int mistakes) {
        MvcTestResult puzzle = racePuzzle(as, code, position);
        assertThat(puzzle).hasStatusOk();
        assertThat(complete(as, ((Number) read(puzzle, "$.attempt.id")).longValue(), mistakes, "")).hasStatusOk();
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    @Nested
    class Lobby {

        @Test
        void aHostOpensOneAndOthersJoinByItsCode() {
            String code = party("host", "race", "easy", "hard");
            jdbc.update("UPDATE players SET display_name = 'Host' WHERE firebase_uid = 'host'");

            assertThat(join(player("bob"), code.toLowerCase())).hasStatusOk();

            MvcTestResult seen = state(player("bob"), code);
            assertThat(seen).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("lobby");
            assertThat(seen).bodyJson().extractingPath("$.mode").isEqualTo("race");
            assertThat(seen).bodyJson().extractingPath("$.difficulties").isEqualTo(List.of("easy", "hard"));
            assertThat(seen).bodyJson().extractingPath("$.member").isEqualTo(true);
            assertThat(seen).bodyJson().extractingPath("$.host").isEqualTo(false);
            assertThat(seen).bodyJson().extractingPath("$.members[*].displayName").isEqualTo(Arrays.asList("Host", null));
            assertThat(seen).bodyJson().extractingPath("$.members[*].host").isEqualTo(List.of(true, false));
            assertThat(seen).bodyJson().extractingPath("$.members[*].you").isEqualTo(List.of(false, true));
            assertThat(seen).bodyJson().extractingPath("$.pollAfterMs").isEqualTo(3000);
            assertThat(seen).bodyJson().extractingPath("$.lobbyExpiresAt").isNotNull();
            assertThat(seen).bodyJson().extractingPath("$.startsAt").isNull();
        }

        @Test
        void anyoneSignedInMayLookBeforeJoining() {
            String code = party("host", "race", "easy");
            assertThat(state(player("carol"), code)).hasStatusOk().bodyJson().extractingPath("$.member").isEqualTo(false);
            assertThat(state(player("carol"), "ZZZZZZZZ")).hasStatus(HttpStatus.NOT_FOUND);
        }

        @Test
        void joiningTwiceChangesNothing() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            assertThat(join(player("bob"), code)).hasStatusOk();
            assertThat(count("SELECT count(*) FROM party_members")).isEqualTo(2);
        }

        @Test
        void holdsAtMostMaxMembers() {
            String code = party("host", "race", "easy");
            for (int i = 1; i < PartyService.MAX_MEMBERS; i++) {
                assertThat(join(player("p" + i), code)).hasStatusOk();
            }
            assertThat(join(player("late"), code)).hasStatus(HttpStatus.CONFLICT)
                    .bodyJson().extractingPath("$.detail").asString().contains("full");
        }

        @Test
        void aMemberLeavingTheLobbyIsRemoved() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            assertThat(leave(player("bob"), code)).hasStatus(HttpStatus.NO_CONTENT);
            assertThat(count("SELECT count(*) FROM party_members")).isOne();
            // And may come back while it's a lobby.
            assertThat(join(player("bob"), code)).hasStatusOk();
        }

        @Test
        void theHostLeavingClosesIt() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            leave(google("host"), code);

            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("cancelled");
            assertThat(join(player("carol"), code)).hasStatus(HttpStatus.CONFLICT);
        }

        @Test
        void anUnstartedLobbyClosesAfterAWhile() {
            String code = party("host", "race", "easy");
            jdbc.update("UPDATE parties SET created_at = now() - interval '31 minutes'");

            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("cancelled");
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.pollAfterMs").isNull();
        }

        @Test
        void aPollSeeingItExpiredDoesntCloseItOnceTheHostHasStarted() throws Exception {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            jdbc.update("UPDATE parties SET created_at = now() - interval '31 minutes'");

            // Expired to the poll, just in time to the host.
            MvcTestResult poll = new OverlappingRequests(jdbc, transactionManager).run(() -> {
                jdbc.update("UPDATE parties SET created_at = now()");
                assertThat(start(google("host"), code)).hasStatusOk();
            }, () -> state(player("bob"), code));

            assertThat(poll).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("running");
            assertThat(state(google("host"), code)).bodyJson().extractingPath("$.status").isEqualTo("running");
        }

        @Test
        void openingAnotherClosesTheHostsOldLobby() {
            String first = party("host", "race", "easy");
            party("host", "coop", "hard");
            assertThat(state(google("host"), first)).bodyJson().extractingPath("$.status").isEqualTo("cancelled");
        }

        @Test
        void needsOneToThreePuzzlesAndAMode() {
            assertThat(create(google("host"), "race")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(create(google("host"), "race", "easy", "easy", "easy", "easy")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(create(google("host"), "relay", "easy")).hasStatus(HttpStatus.BAD_REQUEST);
        }
    }

    @Nested
    class HostingLimit {

        /** A party the host started some time ago, straight in the database. */
        private void startedAgo(String uid, String ago) {
            jdbc.update("""
                    INSERT INTO parties (code, mode, host_id, status, started_at, starts_at, finished_at)
                    SELECT substr(md5(random()::text), 1, 8), 'RACE', id, 'FINISHED', now() - ?::interval, now() - ?::interval, now()
                    FROM players WHERE firebase_uid = ?
                    """, ago, ago, uid);
        }

        @Test
        void hostingNeedsGoogle() {
            assertThat(create(player("anon"), "race", "easy")).hasStatus(HttpStatus.FORBIDDEN)
                    .bodyJson().extractingPath("$.detail").asString().contains("Google");
        }

        @Test
        void aWeekHasFreePartiesThenTheNextFreesUp() {
            assertThat(mvc.get().uri("/api/players/me").with(google("host"))).hasStatusOk();
            startedAgo("host", "6 days");
            startedAgo("host", "2 days");
            assertThat(mvc.get().uri("/api/parties/allowance").with(google("host"))).hasStatusOk().bodyJson()
                    .extractingPath("$.partiesLeft").isEqualTo(1);
            startedAgo("host", "1 day");

            MvcTestResult refused = create(google("host"), "race", "easy");
            assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
                    .bodyJson().extractingPath("$.limit").isEqualTo(PartyService.FREE_PARTIES);
            // The oldest leaves the week in a day.
            Instant next = Instant.parse(read(refused, "$.nextPartyAt"));
            assertThat(next).isBetween(Instant.now().plusSeconds(23 * 3600), Instant.now().plusSeconds(25 * 3600));
            // A week ago no longer counts.
            jdbc.update("UPDATE parties SET started_at = now() - interval '8 days' WHERE started_at < now() - interval '5 days'");
            assertThat(create(google("host"), "race", "easy")).hasStatus(HttpStatus.CREATED);
        }

        @Test
        void lobbiesNeverStartedDontCount() {
            for (int i = 0; i < PartyService.FREE_PARTIES + 1; i++) {
                assertThat(create(google("host"), "race", "easy")).hasStatus(HttpStatus.CREATED);
            }
            assertThat(mvc.get().uri("/api/parties/allowance").with(google("host"))).bodyJson()
                    .extractingPath("$.partiesLeft").isEqualTo(PartyService.FREE_PARTIES);
        }

        @Test
        void supportersHaveNoLimit() {
            assertThat(mvc.get().uri("/api/players/me").with(google("host"))).hasStatusOk();
            jdbc.update("UPDATE players SET supporter_since = now() - interval '1 day' WHERE firebase_uid = 'host'");
            for (int i = 0; i < PartyService.FREE_PARTIES; i++) {
                startedAgo("host", "1 hour");
            }
            assertThat(create(google("host"), "race", "easy")).hasStatus(HttpStatus.CREATED);
            assertThat(mvc.get().uri("/api/parties/allowance").with(google("host"))).bodyJson()
                    .extractingPath("$.partiesLeft").isNull();
        }
    }

    @Nested
    class Start {

        @Test
        void onlyTheHostStartsItWithAnotherPlayer() {
            String code = party("host", "race", "easy");
            assertThat(start(google("host"), code)).hasStatus(HttpStatus.CONFLICT)
                    .bodyJson().extractingPath("$.detail").asString().contains("one more player");
            join(player("bob"), code);
            assertThat(start(player("bob"), code)).hasStatus(HttpStatus.FORBIDDEN);

            MvcTestResult started = start(google("host"), code);
            assertThat(started).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("running");
            assertThat(started).bodyJson().extractingPath("$.startsAt").isNotNull();
            assertThat(start(google("host"), code)).hasStatus(HttpStatus.CONFLICT);
            assertThat(join(player("carol"), code)).hasStatus(HttpStatus.CONFLICT);
        }

        @Test
        void picksDistinctPoolPuzzlesOfTheDifficulties() {
            String code = started("race", "easy", "hard", "easy");
            List<Long> picked = jdbc.queryForList("SELECT puzzle_id FROM party_puzzles ORDER BY position", Long.class);
            assertThat(picked).hasSize(3).doesNotHaveDuplicates();
            assertThat(picked.get(1)).isEqualTo(hard.getId());
            assertThat(List.of(picked.get(0), picked.get(2))).containsExactlyInAnyOrder(easy1.getId(), easy2.getId());
            // Not shown to anyone yet.
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.shareCodes").asArray().isEmpty();
        }

        @Test
        void prefersPuzzlesNoMemberHasPlayedAndNeverOneAMemberHasOpen() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            // Bob solved easy1 and has easy2 open: easy1 is picked, as a repeat beats a collision.
            jdbc.update("""
                    INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                    SELECT id, ?, now(), now(), 1000 FROM players WHERE firebase_uid = 'bob'
                    """, easy1.getId());
            jdbc.update("INSERT INTO attempts (player_id, puzzle_id, started_at) SELECT id, ?, now() FROM players WHERE firebase_uid = 'bob'",
                    easy2.getId());

            start(google("host"), code);
            assertThat(jdbc.queryForObject("SELECT puzzle_id FROM party_puzzles", Long.class)).isEqualTo(easy1.getId());
        }

        @Test
        void countsTowardTheHostsLimit() {
            started("race", "easy");
            assertThat(mvc.get().uri("/api/parties/allowance").with(google("host"))).bodyJson()
                    .extractingPath("$.partiesLeft").isEqualTo(PartyService.FREE_PARTIES - 1);
        }
    }

    @Nested
    class Race {

        @Test
        void nothingIsShownBeforeTheStart() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            start(google("host"), code);

            assertThat(racePuzzle(player("bob"), code, 1)).hasStatus(HttpStatus.TOO_EARLY)
                    .bodyJson().extractingPath("$.startsAt").isNotNull();
        }

        @Test
        void theFirstPuzzleIsTimedFromThePartysStartWithoutItsShareCode() {
            String code = started("race", "easy", "hard");
            Instant startsAt = jdbc.queryForObject("SELECT starts_at FROM parties", Instant.class);

            MvcTestResult first = racePuzzle(player("bob"), code, 1);
            assertThat(first).hasStatusOk().bodyJson().extractingPath("$.count").isEqualTo(2);
            assertThat(first).bodyJson().extractingPath("$.puzzle.shareCode").isNull();
            assertThat(first).bodyJson().extractingPath("$.puzzle.givens").isEqualTo(Arrays.stream(GIVENS).boxed().toList());
            assertThat(Instant.parse(read(first, "$.attempt.startedAt"))).isEqualTo(startsAt);
            // Asking again is the same attempt.
            assertThat(racePuzzle(player("bob"), code, 1)).bodyJson().extractingPath("$.attempt.id")
                    .isEqualTo(read(first, "$.attempt.id"));
        }

        @Test
        void theNextPuzzleOpensOnceTheOneBeforeIsSolvedAndIsTimedFromThen() {
            String code = started("race", "easy", "hard");
            assertThat(racePuzzle(player("bob"), code, 2)).hasStatus(HttpStatus.CONFLICT);
            solve(player("bob"), code, 1, 0);

            MvcTestResult second = racePuzzle(player("bob"), code, 2);
            assertThat(second).hasStatusOk();
            Instant solvedFirst = jdbc.queryForObject("""
                    SELECT a.completed_at FROM attempts a JOIN party_puzzles pp ON pp.puzzle_id = a.puzzle_id WHERE pp.position = 1
                    """, Instant.class);
            assertThat(Instant.parse(read(second, "$.attempt.startedAt"))).isEqualTo(solvedFirst);
        }

        @Test
        void askingAgainForASolvedPuzzleAnswersWithTheSolve() {
            String code = started("race", "easy", "hard");
            solve(player("bob"), code, 1, 0);
            long solvedId = jdbc.queryForObject("SELECT id FROM attempts WHERE completed_at IS NOT NULL", Long.class);

            MvcTestResult again = racePuzzle(player("bob"), code, 1);
            assertThat(again).hasStatusOk().bodyJson().extractingPath("$.attempt.id").isEqualTo((int) solvedId);
            assertThat(again).bodyJson().extractingPath("$.attempt.completedAt").isNotNull();
            assertThat(count("SELECT count(*) FROM attempts")).isOne();
            assertThat(racePuzzle(player("bob"), code, 2)).hasStatusOk();
        }

        @Test
        void aRunningRacesPuzzlesStayOffRecentAndHistoryTillItsOver() {
            String code = started("race", "easy", "hard");
            solve(player("bob"), code, 1, 0);
            racePuzzle(player("bob"), code, 2);
            long bob = jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = 'bob'", Long.class);

            assertThat(mvc.get().uri("/api/players/me/recent").with(player("bob"))).hasStatusOk()
                    .bodyJson().extractingPath("$").asArray().isEmpty();
            assertThat(mvc.get().uri("/api/players/{id}/history", bob).with(player("bob"))).hasStatusOk()
                    .bodyJson().extractingPath("$.entries").asArray().isEmpty();

            solve(player("bob"), code, 2, 0);
            solve(google("host"), code, 1, 0);
            solve(google("host"), code, 2, 0);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("finished");
            assertThat(mvc.get().uri("/api/players/me/recent").with(player("bob")))
                    .bodyJson().extractingPath("$").asArray().hasSize(2);
        }

        @Test
        void aSolveAfterTheTimeLimitDoesntCount() {
            String code = started("race", "easy");
            MvcTestResult puzzle = racePuzzle(player("bob"), code, 1);
            long attemptId = ((Number) read(puzzle, "$.attempt.id")).longValue();
            // No one has looked since the limit passed, so the race is still running in the database.
            jdbc.update("UPDATE parties SET starts_at = now() - interval '3 hours', started_at = now() - interval '3 hours'");

            assertThat(complete(player("bob"), attemptId, 0, "")).hasStatus(HttpStatus.CONFLICT);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("finished");
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.members[?(@.you == true)].totalMs")
                    .isEqualTo(Arrays.asList((Object) null));
        }

        @Test
        void isTimedByTheServerAloneAndItsClockNeverRestarts() {
            String code = started("race", "easy");
            MvcTestResult puzzle = racePuzzle(player("bob"), code, 1);
            long attemptId = ((Number) read(puzzle, "$.attempt.id")).longValue();
            long puzzleId = ((Number) read(puzzle, "$.puzzle.id")).longValue();
            String startedAt = read(puzzle, "$.attempt.startedAt");

            assertThat(mvc.post().uri("/api/attempts").with(player("bob")).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"puzzleId\": %d, \"restart\": true}".formatted(puzzleId)))
                    .hasStatusOk().bodyJson().extractingPath("$.startedAt").isEqualTo(startedAt);

            MvcTestResult done = complete(player("bob"), attemptId, 0, ", \"activeMs\": 5, \"lateByMs\": 999999");
            assertThat(done).hasStatusOk().bodyJson().extractingPath("$.activeMs").isNull();
            assertThat(done).bodyJson().extractingPath("$.late").isEqualTo(false);
            assertThat(((Number) read(done, "$.elapsedMs")).longValue()).isGreaterThanOrEqualTo(1000);
        }

        @Test
        void reportedProgressShowsToTheOthers() {
            String code = started("race", "easy");
            racePuzzle(player("bob"), code, 1);
            int empty = 81 - TestPuzzles.CLUE_COUNT;

            MvcTestResult reported = mvc.put().uri("/api/parties/{code}/progress", code).with(player("bob"))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"position\": 1, \"filled\": %d}".formatted(empty / 2)).exchange();
            assertThat(reported).hasStatusOk().bodyJson().extractingPath("$.pollAfterMs").isEqualTo(2500);

            assertThat(state(google("host"), code)).bodyJson()
                    .extractingPath("$.members[?(@.you == false)].filledPercent").isEqualTo(List.of(empty / 2 * 100 / empty));
        }

        @Test
        void finishesOnceEveryoneHasAndRanksByTimePlusPenalties() {
            String code = started("race", "easy", "hard");
            jdbc.update("UPDATE players SET display_name = firebase_uid");
            solve(player("bob"), code, 1, 2);
            solve(player("bob"), code, 2, 0);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("running");
            solve(google("host"), code, 1, 0);
            solve(google("host"), code, 2, 0);

            MvcTestResult results = state(player("bob"), code);
            assertThat(results).bodyJson().extractingPath("$.status").isEqualTo("finished");
            // Only to notice a rematch (see Rematch).
            assertThat(results).bodyJson().extractingPath("$.pollAfterMs").isEqualTo((int) PartyStateAssembler.REMATCH_POLL_MS);
            assertThat(results).bodyJson().extractingPath("$.shareCodes").asArray().hasSize(2);
            // Bob's two mistakes cost 48 s, more than he was ahead.
            assertThat(results).bodyJson().extractingPath("$.members[*].displayName").isEqualTo(List.of("host", "bob"));
            assertThat(results).bodyJson().extractingPath("$.members[*].rank").isEqualTo(List.of(1, 2));
            assertThat(results).bodyJson().extractingPath("$.members[1].penaltyMs").isEqualTo(48000);
            assertThat(results).bodyJson().extractingPath("$.members[1].splits[*].position").isEqualTo(List.of(1, 2));
            long total = ((Number) read(results, "$.members[1].totalMs")).longValue();
            long splits = JsonPath.<List<Number>>read(json(results), "$.members[1].splits[*].elapsedMs").stream().mapToLong(Number::longValue).sum();
            assertThat(total).isEqualTo(splits + 48000);
        }

        @Test
        void aPlayerWhoLeavesIsOutAndTheRestFinishWithoutThem() {
            String code = started("race", "easy");
            racePuzzle(player("bob"), code, 1);
            assertThat(leave(player("bob"), code)).hasStatus(HttpStatus.NO_CONTENT);
            assertThat(racePuzzle(player("bob"), code, 1)).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(count("SELECT count(*) FROM attempts WHERE completed_at IS NULL")).isZero();

            solve(google("host"), code, 1, 0);
            MvcTestResult results = state(google("host"), code);
            assertThat(results).bodyJson().extractingPath("$.status").isEqualTo("finished");
            assertThat(results).bodyJson().extractingPath("$.members[*].left").isEqualTo(List.of(false, true));
            assertThat(join(player("bob"), code)).hasStatus(HttpStatus.CONFLICT);
        }

        @Test
        void endsAtTheTimeLimitClearingUnfinishedAttempts() {
            String code = started("race", "easy");
            racePuzzle(player("bob"), code, 1);
            jdbc.update("UPDATE parties SET starts_at = now() - interval '3 hours'");

            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("finished");
            assertThat(count("SELECT count(*) FROM attempts")).isZero();
        }

        @Test
        void outsidersCantPlayAndPollsArentCached() {
            String code = started("race", "easy");
            assertThat(racePuzzle(player("carol"), code, 1)).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(state(player("bob"), code)).headers()
                    .hasValue("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
        }

        @Test
        void aRaceSolveCountsOnThePuzzlesLeaderboard() {
            String code = started("race", "easy");
            solve(player("bob"), code, 1, 0);
            String shareCode = jdbc.queryForObject("""
                    SELECT p.share_code FROM puzzles p JOIN party_puzzles pp ON pp.puzzle_id = p.id
                    """, String.class);
            assertThat(mvc.get().uri("/api/puzzles/{code}/leaderboard", shareCode).with(player("bob")))
                    .hasStatusOk().bodyJson().extractingPath("$.you").isNotNull();
        }
    }

    @Nested
    class Coop {

        private MvcTestResult board(RequestPostProcessor as, String code, int position) {
            return mvc.get().uri("/api/parties/{code}/boards/{position}", code, position).with(as).exchange();
        }

        private MvcTestResult move(RequestPostProcessor as, String code, int position, int cell, int digit) {
            return mvc.post().uri("/api/parties/{code}/boards/{position}/moves", code, position).with(as)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"cell\": %d, \"digit\": %d}".formatted(cell, digit)).exchange();
        }

        private int firstEmpty() {
            for (int i = 0; i < GIVENS.length; i++) {
                if (GIVENS[i] == 0) {
                    return i;
                }
            }
            throw new IllegalStateException();
        }

        /** Fills every empty cell of the board, taking turns between the two players. */
        private void fill(String code, int position) {
            int turn = 0;
            for (int i = 0; i < GIVENS.length; i++) {
                if (GIVENS[i] == 0) {
                    assertThat(move(turn++ % 2 == 0 ? google("host") : player("bob"), code, position, i, SOLUTION[i])).hasStatusOk();
                }
            }
        }

        private MvcTestResult notes(RequestPostProcessor as, String code, int position, String changes) {
            return mvc.post().uri("/api/parties/{code}/boards/{position}/notes", code, position).with(as)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"changes\": [%s]}".formatted(changes)).exchange();
        }

        private static String change(int cell, int add, int remove) {
            return "{\"cell\": %d, \"add\": %d, \"remove\": %d}".formatted(cell, add, remove);
        }

        /** A started co-op party of host and bob that shares its notes. */
        private String sharing() {
            MvcTestResult created = mvc.post().uri("/api/parties").with(google("host")).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"mode\": \"coop\", \"difficulties\": [\"easy\"], \"sharedNotes\": true}").exchange();
            assertThat(created).hasStatus(HttpStatus.CREATED).bodyJson().extractingPath("$.sharedNotes").isEqualTo(true);
            String code = read(created, "$.code");
            assertThat(join(player("bob"), code)).hasStatusOk();
            assertThat(start(google("host"), code)).hasStatusOk();
            begin(code);
            return code;
        }

        @Test
        void sharedNotesAreTheTeamsAndChangesFromEachPlayerAllCount() {
            String code = sharing();
            int cell = firstEmpty();
            MvcTestResult fresh = state(player("bob"), code);
            assertThat(fresh).bodyJson().extractingPath("$.board.notes").asArray().hasSize(GIVENS.length).containsOnly(0);
            assertThat(fresh).bodyJson().extractingPath("$.board.notesVersion").isEqualTo(0);

            // Bob pencils in 2 and 4; the host adds 6 and takes out 2: both count.
            MvcTestResult bobs = notes(player("bob"), code, 1, change(cell, (1 << 2) | (1 << 4), 0));
            assertThat(bobs).hasStatusOk().bodyJson().extractingPath("$.notes[" + cell + "]").isEqualTo((1 << 2) | (1 << 4));
            assertThat(bobs).bodyJson().extractingPath("$.notesVersion").isEqualTo(1);
            assertThat(notes(google("host"), code, 1, change(cell, 1 << 6, 1 << 2))).hasStatusOk();
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.board.notes[" + cell + "]").isEqualTo((1 << 4) | (1 << 6));
            assertThat(board(player("bob"), code, 1)).bodyJson().extractingPath("$.board.notesVersion").isEqualTo(2);

            // Filling the cell clears its notes, and a note there afterward is left out.
            MvcTestResult filled = move(google("host"), code, 1, cell, SOLUTION[cell]);
            assertThat(filled).hasStatusOk().bodyJson().extractingPath("$.board.notes[" + cell + "]").isEqualTo(0);
            assertThat(notes(player("bob"), code, 1, change(cell, 1 << 3, 0))).hasStatusOk()
                    .bodyJson().extractingPath("$.notes[" + cell + "]").isEqualTo(0);
        }

        @Test
        void aDigitFillingItsLastPlaceInARowClearsItFromTheRowsNotes() {
            String code = sharing();
            // An empty cell whose digit appears once per row (not 1 or 5), and another empty cell in its row.
            int cell = -1;
            int other = -1;
            for (int i = 0; i < GIVENS.length && other < 0; i++) {
                if (GIVENS[i] != 0 || SOLUTION[i] == 1 || SOLUTION[i] == 5) {
                    continue;
                }
                for (int j = i / 9 * 9; j < i / 9 * 9 + 9; j++) {
                    if (j != i && GIVENS[j] == 0) {
                        cell = i;
                        other = j;
                        break;
                    }
                }
            }
            int digit = SOLUTION[cell];
            assertThat(notes(player("bob"), code, 1, change(other, (1 << digit) | (1 << 1), 0))).hasStatusOk();
            assertThat(move(player("bob"), code, 1, cell, digit)).hasStatusOk();
            assertThat(state(google("host"), code)).bodyJson().extractingPath("$.board.notes[" + other + "]").isEqualTo(1 << 1);
        }

        @Test
        void notesStayEachPlayersOwnUnlessTheHostSharesThem() {
            String code = started("coop", "easy");
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.sharedNotes").isEqualTo(false);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.board.notes").isNull();
            assertThat(notes(player("bob"), code, 1, change(firstEmpty(), 1 << 2, 0))).hasStatus(HttpStatus.CONFLICT);
        }

        @Test
        void onlyCellsAndDigitsOnTheBoardAndOnlyForMembers() {
            String code = sharing();
            int cell = firstEmpty();
            // 7 and 8 aren't in the first nine digits of pi.
            assertThat(notes(player("bob"), code, 1, change(cell, 1 << 7, 0))).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(notes(player("bob"), code, 1, change(GIVENS.length, 1 << 2, 0))).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(notes(player("bob"), code, 1, change(cell, 1 << 2, 0) + ", " + change(cell, 1 << 3, 0)))
                    .hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(notes(player("carol"), code, 1, change(cell, 1 << 2, 0))).hasStatus(HttpStatus.FORBIDDEN);
        }

        @Test
        void aCorrectDigitFillsTheCellForEveryone() {
            String code = started("coop", "easy");
            int cell = firstEmpty();

            MvcTestResult moved = move(player("bob"), code, 1, cell, SOLUTION[cell]);
            assertThat(moved).hasStatusOk().bodyJson().extractingPath("$.correct").isEqualTo(true);
            assertThat(moved).bodyJson().extractingPath("$.board.version").isEqualTo(1);

            MvcTestResult seen = state(google("host"), code);
            assertThat(seen).bodyJson().extractingPath("$.board.values[" + cell + "]").isEqualTo(SOLUTION[cell]);
            assertThat(seen).bodyJson().extractingPath("$.pollAfterMs").isEqualTo(1500);
            assertThat(board(google("host"), code, 1)).hasStatusOk().bodyJson()
                    .extractingPath("$.board.values[" + cell + "]").isEqualTo(SOLUTION[cell]);
        }

        @Test
        void aWrongDigitIsOnlyThatPlayersMistake() {
            String code = started("coop", "easy");
            int cell = firstEmpty();
            int wrong = SOLUTION[cell] == 2 ? 3 : 2;

            MvcTestResult moved = move(player("bob"), code, 1, cell, wrong);
            assertThat(moved).hasStatusOk().bodyJson().extractingPath("$.correct").isEqualTo(false);
            assertThat(moved).bodyJson().extractingPath("$.mistakes").isEqualTo(1);
            assertThat(moved).bodyJson().extractingPath("$.board.version").isEqualTo(0);
            assertThat(state(google("host"), code)).bodyJson().extractingPath("$.board.values[" + cell + "]").isEqualTo(0);
        }

        @Test
        void aDigitThatIsntInPiIsRefusedNotAMistake() {
            String code = started("coop", "easy");
            int cell = firstEmpty();
            assertThat(move(player("bob"), code, 1, cell, 7)).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(move(player("bob"), code, 1, cell, 8)).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(move(player("bob"), code, 1, cell, 0)).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(count("SELECT count(*) FROM coop_moves")).isZero();
        }

        @Test
        void whoeverFillsACellFirstGetsTheCredit() {
            String code = started("coop", "easy");
            int cell = firstEmpty();
            move(player("bob"), code, 1, cell, SOLUTION[cell]);

            MvcTestResult late = move(google("host"), code, 1, cell, SOLUTION[cell]);
            assertThat(late).hasStatusOk().bodyJson().extractingPath("$.correct").isEqualTo(true);
            assertThat(late).bodyJson().extractingPath("$.board.version").isEqualTo(1);
            assertThat(count("SELECT count(*) FROM coop_moves")).isOne();
        }

        @Test
        void fillingABoardOpensTheNextAndTheLastFinishesThePartyWithoutAttempts() {
            String code = started("coop", "easy", "hard");
            assertThat(move(player("bob"), code, 2, firstEmpty(), 1)).hasStatus(HttpStatus.CONFLICT);
            int cell = firstEmpty();
            move(player("bob"), code, 1, cell, SOLUTION[cell] == 2 ? 3 : 2);
            fill(code, 1);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.board.position").isEqualTo(2);
            fill(code, 2);

            MvcTestResult results = state(player("bob"), code);
            assertThat(results).bodyJson().extractingPath("$.status").isEqualTo("finished");
            long teamMs = ((Number) read(results, "$.teamMs")).longValue();
            assertThat(teamMs).isGreaterThanOrEqualTo(12000);
            int empty = 81 - TestPuzzles.CLUE_COUNT;
            assertThat(results).bodyJson().extractingPath("$.members[*].placed").isEqualTo(List.of(empty, empty));
            assertThat(results).bodyJson().extractingPath("$.members[?(@.you == true)].mistakes").isEqualTo(List.of(1));
            // Co-op stays off leaderboards, streaks and history.
            assertThat(count("SELECT count(*) FROM attempts")).isZero();
            assertThat(move(player("bob"), code, 2, firstEmpty(), 1)).hasStatus(HttpStatus.CONFLICT);
        }

        @Test
        void onlyMembersPlayAndOnlyOnceItsStarted() {
            String code = party("host", "coop", "easy");
            join(player("bob"), code);
            start(google("host"), code);
            assertThat(board(player("bob"), code, 1)).hasStatus(HttpStatus.TOO_EARLY);
            begin(code);
            assertThat(board(player("carol"), code, 1)).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(racePuzzle(player("bob"), code, 1)).hasStatus(HttpStatus.CONFLICT);
        }
    }

    @Test
    void needsAToken() {
        assertThat(mvc.get().uri("/api/parties/allowance")).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(mvc.post().uri("/api/parties").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    private MvcTestResult settings(RequestPostProcessor as, String code, String mode, String... difficulties) {
        String list = String.join(", ", Arrays.stream(difficulties).map(d -> "\"" + d + "\"").toList());
        return mvc.put().uri("/api/parties/{code}/settings", code).with(as).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\": \"%s\", \"difficulties\": [%s]}".formatted(mode, list)).exchange();
    }

    private MvcTestResult rematch(RequestPostProcessor as, String code) {
        return mvc.post().uri("/api/parties/{code}/rematch", code).with(as).exchange();
    }

    @Nested
    class Settings {

        @Test
        void theHostChangesTheModeAndPuzzlesInTheLobby() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);

            MvcTestResult changed = settings(google("host"), code, "coop", "hard", "easy");
            assertThat(changed).hasStatusOk().bodyJson().extractingPath("$.mode").isEqualTo("coop");
            assertThat(changed).bodyJson().extractingPath("$.difficulties").isEqualTo(List.of("hard", "easy"));
            // Everyone sees it, and the start picks puzzles of the new difficulties.
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.difficulties").isEqualTo(List.of("hard", "easy"));
            assertThat(start(google("host"), code)).hasStatusOk();
            assertThat(jdbc.queryForList("SELECT puzzle_id FROM party_puzzles ORDER BY position", Long.class).getFirst())
                    .isEqualTo(hard.getId());
            assertThat(count("SELECT count(*) FROM coop_boards")).isEqualTo(2);
        }

        @Test
        void theHostChoosesWhetherCoopNotesAreSharedButNeverInARace() {
            String code = party("host", "coop", "easy");
            assertThat(state(google("host"), code)).bodyJson().extractingPath("$.sharedNotes").isEqualTo(false);
            MvcTestResult shared = mvc.put().uri("/api/parties/{code}/settings", code).with(google("host")).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"mode\": \"coop\", \"difficulties\": [\"easy\"], \"sharedNotes\": true}").exchange();
            assertThat(shared).hasStatusOk().bodyJson().extractingPath("$.sharedNotes").isEqualTo(true);
            MvcTestResult race = mvc.put().uri("/api/parties/{code}/settings", code).with(google("host")).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"mode\": \"race\", \"difficulties\": [\"easy\"], \"sharedNotes\": true}").exchange();
            assertThat(race).hasStatusOk().bodyJson().extractingPath("$.sharedNotes").isEqualTo(false);
        }

        @Test
        void onlyTheHostAndOnlyBeforeTheStart() {
            String code = party("host", "race", "easy");
            join(player("bob"), code);
            assertThat(settings(player("bob"), code, "race", "hard")).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(settings(google("host"), code, "race")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(settings(google("host"), code, "race", "easy", "easy", "easy", "easy")).hasStatus(HttpStatus.BAD_REQUEST);
            start(google("host"), code);
            assertThat(settings(google("host"), code, "race", "hard")).hasStatus(HttpStatus.CONFLICT);
            assertThat(settings(google("host"), "NOPARTY2", "race", "hard")).hasStatus(HttpStatus.NOT_FOUND);
        }
    }

    @Nested
    class Rematch {

        /** A finished race of host and bob. */
        private String finished() {
            String code = started("race", "easy");
            solve(google("host"), code, 1, 0);
            solve(player("bob"), code, 1, 0);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.status").isEqualTo("finished");
            return code;
        }

        @Test
        void theHostOpensALobbyWithTheSameSettingsThatTheOthersCanFollow() {
            String code = finished();
            // The results page keeps polling, to notice a rematch.
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.pollAfterMs").isEqualTo((int) PartyStateAssembler.REMATCH_POLL_MS);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.rematchCode").isNull();

            MvcTestResult opened = rematch(google("host"), code);
            assertThat(opened).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("lobby");
            String next = read(opened, "$.code");
            assertThat(next).isNotEqualTo(code);
            assertThat(opened).bodyJson().extractingPath("$.mode").isEqualTo("race");
            assertThat(opened).bodyJson().extractingPath("$.difficulties").isEqualTo(List.of("easy"));
            assertThat(opened).bodyJson().extractingPath("$.host").isEqualTo(true);

            MvcTestResult old = state(player("bob"), code);
            assertThat(old).bodyJson().extractingPath("$.rematchCode").isEqualTo(next);
            assertThat(old).bodyJson().extractingPath("$.pollAfterMs").isNull();
            // The old results stay as they were.
            assertThat(old).bodyJson().extractingPath("$.status").isEqualTo("finished");
            assertThat(old).bodyJson().extractingPath("$.shareCodes").asArray().hasSize(1);

            assertThat(join(player("bob"), next)).hasStatusOk();
            // Asking again gives the same lobby.
            assertThat(rematch(google("host"), code)).hasStatusOk().bodyJson().extractingPath("$.code").isEqualTo(next);
            // It's a party like any other: starting it counts toward the limit.
            assertThat(start(google("host"), next)).hasStatusOk();
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.rematchCode").isEqualTo(next);
            assertThat(mvc.get().uri("/api/parties/allowance").with(google("host"))).bodyJson()
                    .extractingPath("$.partiesLeft").isEqualTo(PartyService.FREE_PARTIES - 2);
        }

        @Test
        void onlyTheHostAndOnlyOnceItsFinished() {
            String code = started("race", "easy");
            assertThat(rematch(google("host"), code)).hasStatus(HttpStatus.CONFLICT);
            solve(google("host"), code, 1, 0);
            solve(player("bob"), code, 1, 0);
            assertThat(rematch(player("bob"), code)).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(rematch(google("host"), "NOPARTY2")).hasStatus(HttpStatus.NOT_FOUND);
        }

        @Test
        void aClosedRematchIsntOfferedAndANewOneCanBeOpened() {
            String code = finished();
            String first = read(rematch(google("host"), code), "$.code");
            assertThat(leave(google("host"), first)).hasStatus(HttpStatus.NO_CONTENT);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.rematchCode").isNull();
            // The results page goes back to watching, so it sees the next one.
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.pollAfterMs").isEqualTo((int) PartyStateAssembler.REMATCH_POLL_MS);

            String second = read(rematch(google("host"), code), "$.code");
            assertThat(second).isNotEqualTo(first);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.rematchCode").isEqualTo(second);
        }

        @Test
        void theHostsOtherLobbyClosesAndTheLimitApplies() {
            String code = finished();
            String other = party("host", "coop", "hard");
            String next = read(rematch(google("host"), code), "$.code");
            assertThat(state(google("host"), other)).bodyJson().extractingPath("$.status").isEqualTo("cancelled");
            assertThat(state(google("host"), next)).bodyJson().extractingPath("$.status").isEqualTo("lobby");

            // A second race, and a third party started this week: none left for a rematch.
            String again = finished2();
            jdbc.update("""
                    INSERT INTO parties (code, mode, host_id, status, started_at, starts_at, finished_at)
                    SELECT 'LIMIT234', 'RACE', id, 'FINISHED', now(), now(), now() FROM players WHERE firebase_uid = 'host'
                    """);
            assertThat(rematch(google("host"), again)).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
        }

        /** Another finished race, of host and carol (opening it closes the host's open lobby). */
        private String finished2() {
            String code = party("host", "race", "easy");
            assertThat(join(player("carol"), code)).hasStatusOk();
            assertThat(start(google("host"), code)).hasStatusOk();
            begin(code);
            solve(google("host"), code, 1, 0);
            solve(player("carol"), code, 1, 0);
            return code;
        }

        @Test
        void theResultsStopWatchingForARematchAfterAWhile() {
            String code = finished();
            jdbc.update("UPDATE parties SET finished_at = now() - interval '31 minutes', starts_at = now() - interval '40 minutes', started_at = now() - interval '41 minutes' WHERE code = ?", code);
            assertThat(state(player("bob"), code)).bodyJson().extractingPath("$.pollAfterMs").isNull();
        }
    }
}
