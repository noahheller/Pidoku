package dev.noahheller.pidoku.pidokuapi.profile;

import dev.noahheller.pidoku.pidokuapi.daily.DailyPuzzleService;
import dev.noahheller.pidoku.pidokuapi.daily.DailySlot;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.googlePlayer;
import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class ProfileControllerTest extends IntegrationTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    DailyPuzzleService dailyPuzzleService;

    private void name(String uid, String name) {
        assertThat(update(uid, "{\"displayName\": \"%s\"}".formatted(name))).hasStatusOk();
    }

    private void visibility(String uid, String visibility) {
        assertThat(update(uid, "{\"profileVisibility\": \"%s\"}".formatted(visibility))).hasStatusOk();
    }

    private MvcTestResult update(String uid, String json) {
        return mvc.patch().uri("/api/players/me").with(player(uid))
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
    }


    private long idOf(String uid) {
        return jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = ?", Long.class, uid);
    }

    /** As {@code viewer} signed in with Google (with no Google name, so names set here stay). */
    private MvcTestResult profile(String viewer, String of) {
        return mvc.get().uri("/api/players/{id}/profile?today={today}", idOf(of), dailyPuzzleService.today())
                .with(googlePlayer(viewer, null)).exchange();
    }

    private void solveAt(String uid, LocalDate date, Difficulty difficulty, int seconds, int mistakes, long seed) {
        Puzzle puzzle = dailyPuzzleService.fillWithNew(new DailySlot(date, difficulty),
                TestPuzzles.generated(difficulty, seed)).getPuzzle();
        jdbc.update("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms, mistakes)
                SELECT id, ?, ?::timestamptz - make_interval(secs => ?), ?::timestamptz, ?, ?
                FROM players WHERE firebase_uid = ?
                """, puzzle.getId(), date + "T12:00:00Z", seconds, date + "T12:00:00Z", seconds * 1000L, mistakes, uid);
    }

    @Test
    void aFriendsProfileHasTheirStreaksTotalsBestTimesAndRecentDailies() {
        LocalDate today = dailyPuzzleService.today();
        name("bob", "Bob");
        befriend("alice", "bob");
        solveAt("bob", today.minusDays(20), Difficulty.HARD, 200, 0, 1);
        solveAt("bob", today.minusDays(1), Difficulty.EASY, 90, 2, 2);
        solveAt("bob", today, Difficulty.HARD, 300, 0, 3);
        solveAt("bob", today, Difficulty.EASY, 60, 0, 4);

        assertThat(profile("alice", "bob")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.displayName").isEqualTo("Bob");
            assertThat(json).extractingPath("$.you").isEqualTo(false);
            assertThat(json).extractingPath("$.visibility").isEqualTo("friends");
            assertThat(json).extractingPath("$.friendsSince").isNotNull();
            assertThat(json).extractingPath("$.currentStreak").isEqualTo(2);
            assertThat(json).extractingPath("$.bestStreak").isEqualTo(2);
            assertThat(json).extractingPath("$.dailiesSolved").isEqualTo(4);
            assertThat(json).extractingPath("$.cleanSolves").isEqualTo(3);
            assertThat(json).extractingPath("$.bestTimes").isEqualTo(Map.of("easy", 60000, "hard", 200000));
            // The solve 20 days ago isn't recent; newest date first, easiest first within it.
            assertThat(json).extractingPath("$.recent[*].elapsedMs").isEqualTo(List.of(60000, 300000, 90000));
            assertThat(json).extractingPath("$.recent[0].difficulty").isEqualTo("easy");
        });
    }

    @Test
    void bestTimesIncludeThePenaltiesAndHintedSolvesArentClean() {
        LocalDate today = dailyPuzzleService.today();
        name("alice", "Alice");
        // 50 s with 3 mistakes ranks as 158 s, behind a clean 70 s.
        solveAt("alice", today.minusDays(1), Difficulty.EASY, 50, 3, 1);
        solveAt("alice", today, Difficulty.EASY, 70, 0, 2);
        solveAt("alice", today, Difficulty.HARD, 100, 0, 3);
        jdbc.update("""
                UPDATE attempts SET hints_used = 2, hint_penalty_ms = 30000
                WHERE puzzle_id = (SELECT puzzle_id FROM daily_puzzles WHERE puzzle_date = ? AND difficulty = 'HARD')
                """, today);

        assertThat(profile("alice", "alice")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.bestTimes").isEqualTo(Map.of("easy", 70000, "hard", 130000));
            assertThat(json).extractingPath("$.cleanSolves").isEqualTo(1);
            assertThat(json).extractingPath("$.recent[*].penaltyMs").isEqualTo(List.of(0, 30000, 108000));
            assertThat(json).extractingPath("$.recent[*].hintsUsed").isEqualTo(List.of(0, 2, 0));
        });
    }

    @Test
    void everyoneCanSeeTheirOwnProfileEvenWhenPrivate() {
        name("alice", "Alice");
        visibility("alice", "private");

        assertThat(profile("alice", "alice")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.you").isEqualTo(true);
            assertThat(json).extractingPath("$.visibility").isEqualTo("private");
            assertThat(json).extractingPath("$.friendsSince").isNull();
        });
    }

    @Test
    void aFriendsOnlyProfileIsHiddenFromStrangers() {
        name("bob", "Bob");

        assertThat(profile("alice", "bob")).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void aProfileShowsTheirLessonBadgesEasiestFirstAndTheirSupporterBadge() {
        name("bob", "Bob");
        visibility("bob", "public");
        for (String strategy : List.of("X_WING", "HIDDEN_SINGLE_BOX")) {
            assertThat(mvc.put().uri("/api/practice/lessons/{strategy}", strategy).with(player("bob")))
                    .hasStatus(HttpStatus.NO_CONTENT);
        }
        assertThat(profile("alice", "bob")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.lessons[*].strategy").isEqualTo(List.of("HIDDEN_SINGLE_BOX", "X_WING"));
            assertThat(json).extractingPath("$.lessons[0].completedAt").isNotNull();
            assertThat(json).extractingPath("$.supporterSince").isNull();
        });

        jdbc.update("UPDATE players SET supporter_since = '2026-11-01T00:00:00Z' WHERE firebase_uid = 'bob'");
        assertThat(mvc.put().uri("/api/practice/combos/X_WING").with(player("bob"))).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(profile("alice", "bob")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.supporterSince").isEqualTo("2026-11-01T00:00:00Z");
            // Combos are badges of their own, not lessons.
            assertThat(json).extractingPath("$.combos[*].strategy").isEqualTo(List.of("X_WING"));
            assertThat(json).extractingPath("$.lessons[*].strategy").isEqualTo(List.of("HIDDEN_SINGLE_BOX", "X_WING"));
        });
        // A badge that has run out isn't shown.
        jdbc.update("UPDATE players SET supporter_until = now() - interval '1 day' WHERE firebase_uid = 'bob'");
        assertThat(profile("alice", "bob")).hasStatusOk().bodyJson().extractingPath("$.supporterSince").isNull();
    }

    @Test
    void aPublicProfileIsSeenByAnyone() {
        name("bob", "Bob");
        visibility("bob", "public");

        assertThat(profile("alice", "bob")).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.displayName").isEqualTo("Bob");
            assertThat(json).extractingPath("$.friendsSince").isNull();
        });
    }

    @Test
    void aPrivateProfileIsHiddenEvenFromFriends() {
        name("bob", "Bob");
        befriend("alice", "bob");
        visibility("bob", "private");

        assertThat(profile("alice", "bob")).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void aShadowBannedPlayersProfileIsHiddenFromEveryoneButThemselves() {
        name("bob", "Bob");
        befriend("alice", "bob");
        visibility("bob", "public");
        jdbc.update("UPDATE players SET banned_at = now() WHERE firebase_uid = 'bob'");

        assertThat(profile("alice", "bob")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(profile("carol", "bob")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(profile("bob", "bob")).hasStatusOk().bodyJson().extractingPath("$.you").isEqualTo(true);
    }

    @Test
    void aMissingPlayerLooksLikeAHiddenOne() {
        name("alice", "Alice");

        assertThat(mvc.get().uri("/api/players/{id}/profile?today={today}", 999_999, dailyPuzzleService.today())
                .with(googlePlayer("alice", null))).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void needsAToken() {
        assertThat(mvc.get().uri("/api/players/1/profile?today={today}", dailyPuzzleService.today()))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void anonymousPlayersCantSeeOtherPlayersProfiles() {
        name("bob", "Bob");
        visibility("bob", "public");
        name("alice", "Alice");

        assertThat(mvc.get().uri("/api/players/{id}/profile?today={today}", idOf("bob"), dailyPuzzleService.today())
                .with(player("alice")))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson().extractingPath("$.detail").asString().contains("Sign in with Google");
    }

    @Test
    void aGooglePlayerCanSeeOthersWithATokenFromBeforeTheyLinkedTheirAccount() {
        name("bob", "Bob");
        visibility("bob", "public");
        name("alice", "Alice");
        jdbc.update("UPDATE players SET google_at = now() WHERE firebase_uid = 'alice'");

        assertThat(mvc.get().uri("/api/players/{id}/profile?today={today}", idOf("bob"), dailyPuzzleService.today())
                .with(player("alice"))).hasStatusOk();
    }

    @Test
    void anonymousPlayersCanSeeTheirOwnProfile() {
        name("alice", "Alice");

        assertThat(mvc.get().uri("/api/players/{id}/profile?today={today}", idOf("alice"), dailyPuzzleService.today())
                .with(player("alice"))).hasStatusOk();
    }
}
