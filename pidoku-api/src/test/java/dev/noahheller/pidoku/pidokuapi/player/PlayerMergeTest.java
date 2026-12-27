package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.daily.DailyPuzzleService;
import dev.noahheller.pidoku.pidokuapi.daily.DailySlot;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.OverlappingRequests;
import dev.noahheller.pidoku.pidokuapi.support.PlayerRows;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.googlePlayer;
import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class PlayerMergeTest extends IntegrationTest {

    /**
     * Verifies the anonymous token in the request body: {@code anonymous.<uid>} or
     * {@code google.<uid>} stand for Firebase tokens of that kind; anything else doesn't verify.
     * Replaces the real decoder (Firebase's keys), which backs off when this bean exists. The
     * request's own token is set with {@code TestTokens} and never decoded.
     */
    @TestConfiguration(proxyBeanMethods = false)
    static class Tokens {
        @Bean
        JwtDecoder testJwtDecoder() {
            return token -> {
                String[] parts = token.split("\\.", 2);
                String provider = switch (parts[0]) {
                    case "anonymous" -> "anonymous";
                    case "google" -> "google.com";
                    default -> throw new BadJwtException("Not a test token");
                };
                Instant now = Instant.now();
                return Jwt.withTokenValue(token).header("alg", "none").subject(parts[1])
                        .claim("firebase", Map.of("sign_in_provider", provider))
                        .issuedAt(now).expiresAt(now.plus(1, ChronoUnit.HOURS)).build();
            };
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    DailyPuzzleService dailyPuzzleService;

    @Autowired
    PlatformTransactionManager transactionManager;

    LocalDate today;
    Puzzle puzzle;

    @BeforeEach
    void storePuzzle() {
        today = dailyPuzzleService.today();
        puzzle = dailyPuzzleService.fillWithNew(new DailySlot(today, Difficulty.EASY), TestPuzzles.generated(Difficulty.EASY)).getPuzzle();
    }

    private long addPlayer(String uid, String name) {
        jdbc.update("INSERT INTO players (firebase_uid, display_name) VALUES (?, ?) ON CONFLICT DO NOTHING", uid, name);
        return id(uid);
    }

    private long id(String uid) {
        return jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = ?", Long.class, uid);
    }

    private void solve(String uid, int seconds) {
        jdbc.update("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                SELECT id, ?, now() - interval '10 minutes', now() - interval '10 minutes' + make_interval(secs => ?), ?
                FROM players WHERE firebase_uid = ?
                """, puzzle.getId(), seconds, seconds * 1000L, uid);
    }

    private void start(String uid) {
        jdbc.update("INSERT INTO attempts (player_id, puzzle_id, started_at) SELECT id, ?, now() FROM players WHERE firebase_uid = ?",
                puzzle.getId(), uid);
    }


    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    private MvcTestResult merge(RequestPostProcessor as, String anonymousToken) {
        return mvc.post().uri("/api/players/me/merge").with(as)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"anonymousToken\": \"" + anonymousToken + "\"}")
                .exchange();
    }

    /** A drill of the technique on the fixture puzzle, at the given solve step. */
    private long drill(String strategy, int step) {
        return jdbc.queryForObject("""
                INSERT INTO drills (puzzle_id, step, strategy, board, notes, empty_cells, engine_version)
                VALUES (?, ?, ?, ?, '0', 50, 'test') RETURNING id
                """, Long.class, puzzle.getId(), step, strategy, TestPuzzles.GIVENS);
    }

    private void drillAttempt(String uid, long drillId, String strategy, boolean finished) {
        jdbc.update("""
                INSERT INTO drill_attempts (player_id, drill_id, strategy, started_at, finished_at, outcome)
                SELECT id, ?, ?, now(), CASE WHEN ? THEN now() END, CASE WHEN ? THEN 'CORRECT' END
                FROM players WHERE firebase_uid = ?
                """, drillId, strategy, finished, finished, uid);
    }

    @Test
    void movesPracticeKeepingTheGooglePlayersOpenDrillAndEveryLesson() {
        long google = addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", "Anonymous Pi");
        long a = drill("NAKED_PAIR", 1), b = drill("NAKED_PAIR", 2), c = drill("X_WING", 3);
        drillAttempt("google-uid", a, "NAKED_PAIR", false);
        drillAttempt("anon-uid", b, "NAKED_PAIR", false); // clashes with the Google player's open one
        drillAttempt("anon-uid", a, "NAKED_PAIR", true);
        drillAttempt("anon-uid", c, "X_WING", false);
        jdbc.update("INSERT INTO lesson_completions (player_id, strategy, completed_at) SELECT id, 'NAKED_PAIR', now() FROM players WHERE firebase_uid = 'anon-uid'");
        jdbc.update("INSERT INTO lesson_completions (player_id, strategy, completed_at) SELECT id, s, now() FROM players, unnest(ARRAY['NAKED_PAIR', 'X_WING']) s WHERE firebase_uid = 'google-uid'");

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM drill_attempts WHERE player_id = ?", google)).isEqualTo(3);
        assertThat(count("SELECT count(*) FROM drill_attempts WHERE player_id = ? AND finished_at IS NULL AND drill_id = ?", google, a)).isOne();
        assertThat(count("SELECT count(*) FROM drill_attempts WHERE drill_id = ?", b)).isZero();
        assertThat(count("SELECT count(*) FROM lesson_completions WHERE player_id = ?", google)).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM lesson_completions")).isEqualTo(2);
    }

    @Test
    void movesTheAnonymousSolveOntoTheGooglePlayersLeaderboardEntry() {
        addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", "Anonymous Pi");
        solve("anon-uid", 200);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM players WHERE firebase_uid = 'anon-uid'")).isZero();
        assertThat(mvc.get().uri("/api/puzzles/daily/{date}/leaderboard?difficulty=easy", today))
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo("""
                        {"total": 1, "entries": [{"rank": 1, "displayName": "Noah", "elapsedMs": 200000}]}
                        """);
    }

    @Test
    void ranksTheEarlierOfTwoSolvesOfTheSameDaily() {
        addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", null);
        solve("anon-uid", 100); // Finished first, so it's the one that ranks.
        solve("google-uid", 300);

        merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid");

        assertThat(mvc.get().uri("/api/puzzles/daily/{date}/leaderboard?difficulty=easy", today))
                .bodyJson()
                .isLenientlyEqualTo("""
                        {"total": 1, "entries": [{"displayName": "Noah", "elapsedMs": 100000}]}
                        """);
        assertThat(count("SELECT count(*) FROM attempts WHERE player_id = ?", id("google-uid"))).isEqualTo(2);
    }

    @Test
    void keepsTheGooglePlayersUnfinishedAttemptWhenBothHaveOne() {
        long google = addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", null);
        start("google-uid");
        start("anon-uid");

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM attempts")).isOne();
        assertThat(count("SELECT count(*) FROM attempts WHERE player_id = ?", google)).isOne();
    }

    @Test
    void movesFriendshipsBothWaysWithoutDuplicatesOrSelfFriendship() {
        addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", null);
        addPlayer("bob", "Bob");
        addPlayer("carol", "Carol");
        befriend("anon-uid", "bob");
        befriend("anon-uid", "carol");
        befriend("google-uid", "carol");
        befriend("anon-uid", "google-uid");

        merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid");

        long google = id("google-uid");
        assertThat(count("SELECT count(*) FROM friendships WHERE player_id = ?", google)).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM friendships WHERE friend_id = ?", google)).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM friendships")).isEqualTo(4);
    }

    private void request(String from, String to) {
        jdbc.update("""
                INSERT INTO friend_requests (sender_id, recipient_id)
                SELECT x.id, y.id FROM players x, players y WHERE x.firebase_uid = ? AND y.firebase_uid = ?
                """, from, to);
    }

    @Test
    void movesPartiesWithoutDoublingAMemberOrAnOpenLobby() {
        long google = addPlayer("google-uid", "Noah");
        long anon = addPlayer("anon-uid", null);
        // Each hosts an open lobby; both are in the Google player's.
        jdbc.update("INSERT INTO parties (code, mode, host_id) VALUES ('GOOGLE23', 'RACE', ?), ('ANONYM23', 'RACE', ?)", google, anon);
        jdbc.update("""
                INSERT INTO party_members (party_id, player_id)
                SELECT pa.id, p.id FROM parties pa, players p
                WHERE (pa.code, p.firebase_uid) IN (('GOOGLE23', 'google-uid'), ('GOOGLE23', 'anon-uid'), ('ANONYM23', 'anon-uid'))
                """);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM party_members WHERE player_id = ?", google)).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM party_members")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM parties WHERE host_id = ?", google)).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM parties WHERE status = 'LOBBY'")).isOne();
    }

    @Test
    void whereBothRacedInOnePartyOnlyTheGooglePlayersRaceStaysInIt() {
        long google = addPlayer("google-uid", "Noah");
        long anon = addPlayer("anon-uid", null);
        // Both raced in SHARED23 and solved its puzzle; only the anonymous player raced in ALONE234.
        jdbc.update("""
                INSERT INTO parties (code, mode, host_id, status, started_at, starts_at)
                VALUES ('SHARED23', 'RACE', ?, 'RUNNING', now(), now()), ('ALONE234', 'RACE', ?, 'RUNNING', now(), now())
                """, google, anon);
        jdbc.update("""
                INSERT INTO party_members (party_id, player_id)
                SELECT pa.id, p.id FROM parties pa, players p
                WHERE (pa.code, p.firebase_uid) IN (('SHARED23', 'google-uid'), ('SHARED23', 'anon-uid'), ('ALONE234', 'anon-uid'))
                """);
        solve("google-uid", 60);
        solve("anon-uid", 50);
        jdbc.update("UPDATE attempts SET party_id = (SELECT id FROM parties WHERE code = 'SHARED23')");
        start("anon-uid");
        jdbc.update("UPDATE attempts SET party_id = (SELECT id FROM parties WHERE code = 'ALONE234') WHERE completed_at IS NULL");

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        // The Google player's solve is the party's; the anonymous one's stays a solve, out of it.
        assertThat(count("""
                SELECT count(*) FROM attempts a JOIN parties p ON p.id = a.party_id
                WHERE p.code = 'SHARED23' AND a.player_id = ? AND a.elapsed_ms = 60000
                """, google)).isOne();
        assertThat(count("SELECT count(*) FROM attempts WHERE party_id IS NULL AND elapsed_ms = 50000 AND player_id = ?", google)).isOne();
        // A party only the anonymous player was in moves over whole.
        assertThat(count("""
                SELECT count(*) FROM attempts a JOIN parties p ON p.id = a.party_id
                WHERE p.code = 'ALONE234' AND a.player_id = ? AND a.completed_at IS NULL
                """, google)).isOne();
        assertThat(count("SELECT count(*) FROM players WHERE id = ?", anon)).isZero();
    }

    @Test
    void movesFriendRequestsWithoutOnesBetweenTheTwoOrToFriends() {
        long google = addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", null);
        long bob = addPlayer("bob", "Bob");
        long carol = addPlayer("carol", "Carol");
        long dave = addPlayer("dave", "Dave");
        request("anon-uid", "bob");
        request("carol", "anon-uid");
        request("anon-uid", "google-uid");
        // Already the Google player's friend: the anonymous request to them goes.
        befriend("google-uid", "dave");
        request("anon-uid", "dave");

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM friend_requests")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM friend_requests WHERE sender_id = ? AND recipient_id = ?", google, bob)).isOne();
        assertThat(count("SELECT count(*) FROM friend_requests WHERE sender_id = ? AND recipient_id = ?", carol, google)).isOne();
        assertThat(count("SELECT count(*) FROM friend_requests WHERE recipient_id = ?", dave)).isZero();
    }

    @Test
    void movesEventsPaymentsAndTheSupporterBadge() {
        addPlayer("google-uid", "Noah");
        long anon = addPlayer("anon-uid", null);
        jdbc.update("UPDATE players SET supporter_since = now() - interval '1 day' WHERE id = ?", anon);
        jdbc.update("INSERT INTO events (player_id, type) VALUES (?, 'share')", anon);
        jdbc.update("INSERT INTO kofi_payments (transaction_id, player_id) VALUES ('tx-1', ?)", anon);
        jdbc.update("INSERT INTO supporter_codes (player_id, code, expires_at) VALUES (?, 'PI-ANON', now() + interval '1 day')", anon);

        merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid");

        long google = id("google-uid");
        assertThat(count("SELECT count(*) FROM events WHERE player_id = ?", google)).isOne();
        assertThat(count("SELECT count(*) FROM kofi_payments WHERE player_id = ?", google)).isOne();
        assertThat(count("SELECT count(*) FROM supporter_codes WHERE player_id = ? AND code = 'PI-ANON'", google)).isOne();
        assertThat(count("SELECT count(*) FROM players WHERE id = ? AND supporter_since IS NOT NULL AND supporter_until IS NULL", google)).isOne();
    }

    @Test
    void aShadowBanComesAlongSoTheMovedSolvesStayHidden() {
        addPlayer("google-uid", "Noah");
        long anon = addPlayer("anon-uid", null);
        jdbc.update("UPDATE players SET banned_at = now() WHERE id = ?", anon);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus2xxSuccessful();

        assertThat(count("SELECT count(*) FROM players WHERE id = ? AND banned_at IS NOT NULL", id("google-uid"))).isOne();
    }

    @Test
    void takesTheAnonymousNameOnlyWhenTheGooglePlayerHasNone() {
        addPlayer("google-uid", null);
        addPlayer("anon-uid", "Pi Fan");

        merge(googlePlayer("google-uid", null), "anonymous.anon-uid");

        assertThat(jdbc.queryForObject("SELECT display_name FROM players WHERE firebase_uid = 'google-uid'", String.class)).isEqualTo("Pi Fan");
    }

    @Test
    void createsTheGooglePlayerIfItHasNotMadeARequestYet() {
        addPlayer("anon-uid", null);
        solve("anon-uid", 200);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM attempts WHERE player_id = ?", id("google-uid"))).isOne();
    }

    /** A table left out of the merge would keep its row, or lose it if the row goes with its player. */
    @Test
    void movesARowInEveryTableThatPointsAtPlayers() {
        long google = addPlayer("google-uid", "Noah");
        long anon = addPlayer("anon-uid", null);
        PlayerRows rows = new PlayerRows(jdbc);
        rows.addTo(anon, puzzle);
        assertThat(rows.columnsWith(anon)).as("PlayerRows has a row for each").isEqualTo(rows.columns());

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(rows.columnsWith(google)).isEqualTo(rows.columns());
        assertThat(rows.columnsWith(anon)).isEmpty();
        assertThat(count("SELECT count(*) FROM attempt_placements")).as("the solve's log goes with it").isOne();
    }

    @Test
    void aDeletionArrivingMidMergeTakesTheMovedGamesToo() throws Exception {
        addPlayer("google-uid", "Noah");
        addPlayer("anon-uid", null);
        solve("anon-uid", 100);

        MvcTestResult deletion = new OverlappingRequests(jdbc, transactionManager).run(
                () -> assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.anon-uid")).hasStatus(HttpStatus.NO_CONTENT),
                () -> mvc.delete().uri("/api/players/me").with(googlePlayer("google-uid", "Noah")).exchange());

        assertThat(deletion).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(count("SELECT count(*) FROM attempts")).isZero();
        assertThat(count("SELECT count(*) FROM players")).isZero();
    }

    @Test
    void doesNothingWhenThereIsNoAnonymousPlayer() {
        addPlayer("google-uid", "Noah");
        solve("google-uid", 200);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.never-played")).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(merge(googlePlayer("google-uid", "Noah"), "anonymous.never-played")).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(count("SELECT count(*) FROM attempts")).isOne();
    }

    @Test
    void refusesATokenThatDoesNotVerify() {
        addPlayer("anon-uid", null);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "forged.anon-uid")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(count("SELECT count(*) FROM players WHERE firebase_uid = 'anon-uid'")).isOne();
    }

    @Test
    void refusesToMoveAGooglePlayer() {
        addPlayer("other-google", "Other");
        solve("other-google", 200);

        assertThat(merge(googlePlayer("google-uid", "Noah"), "google.other-google")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(count("SELECT count(*) FROM players WHERE firebase_uid = 'other-google'")).isOne();
    }

    @Test
    void refusesWhenNotSignedInWithGoogle() {
        addPlayer("anon-uid", null);

        assertThat(merge(player("someone-else"), "anonymous.anon-uid")).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(count("SELECT count(*) FROM players WHERE firebase_uid = 'anon-uid'")).isOne();
    }

    @Test
    void needsSignIn() {
        assertThat(mvc.post().uri("/api/players/me/merge").contentType(MediaType.APPLICATION_JSON)
                .content("{\"anonymousToken\": \"anonymous.anon-uid\"}")).hasStatus(HttpStatus.UNAUTHORIZED);
    }
}
