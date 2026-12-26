package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.daily.DailyPuzzleService;
import dev.noahheller.pidoku.pidokuapi.daily.DailySlot;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.PlayerRows;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class PlayerDeletionTest extends IntegrationTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    DailyPuzzleService dailyPuzzleService;

    Puzzle puzzle;

    @BeforeEach
    void storePuzzle() {
        puzzle = dailyPuzzleService.fillWithNew(new DailySlot(dailyPuzzleService.today(), Difficulty.EASY), TestPuzzles.generated(Difficulty.EASY)).getPuzzle();
    }

    private void addPlayer(String uid) {
        jdbc.update("INSERT INTO players (firebase_uid, display_name) VALUES (?, ?) ON CONFLICT DO NOTHING", uid, uid);
    }

    private void solve(String uid) {
        addPlayer(uid);
        jdbc.update("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                SELECT id, ?, now() - interval '2 minutes', now(), 120000 FROM players WHERE firebase_uid = ?
                """, puzzle.getId(), uid);
    }


    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    private MvcTestResult delete(String uid) {
        return mvc.delete().uri("/api/players/me").with(player(uid)).exchange();
    }

    @Test
    void deletesThePlayerTheirAttemptsAndFriendshipsBothWays() {
        solve("alice");
        solve("bob");
        befriend("alice", "bob");

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM players WHERE firebase_uid = 'alice'")).isZero();
        assertThat(count("SELECT count(*) FROM friendships")).isZero();
        assertThat(count("SELECT count(*) FROM attempts a JOIN players p ON p.id = a.player_id WHERE p.firebase_uid = 'bob'")).isOne();
        assertThat(count("SELECT count(*) FROM attempts")).isOne();
    }

    @Test
    void takesThemOutOfPartiesAndClosesTheLobbiesTheyHost() {
        addPlayer("alice");
        addPlayer("bob");
        jdbc.update("""
                INSERT INTO parties (code, mode, host_id) SELECT 'LOBBY234', 'COOP', id FROM players WHERE firebase_uid = 'alice'
                """);
        jdbc.update("""
                INSERT INTO party_members (party_id, player_id)
                SELECT pa.id, p.id FROM parties pa, players p WHERE p.firebase_uid IN ('alice', 'bob')
                """);
        jdbc.update("INSERT INTO party_puzzles (party_id, position, difficulty, puzzle_id) SELECT id, 1, 'EASY', ? FROM parties", puzzle.getId());
        jdbc.update("INSERT INTO coop_boards (party_id, position, board) SELECT id, 1, ? FROM parties", TestPuzzles.GIVENS);
        jdbc.update("""
                INSERT INTO coop_moves (party_id, position, player_id, cell, digit, correct)
                SELECT pa.id, 1, p.id, 0, 1, true FROM parties pa, players p WHERE p.firebase_uid = 'alice'
                """);

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM party_members")).isOne();
        assertThat(count("SELECT count(*) FROM coop_moves")).isZero();
        assertThat(count("SELECT count(*) FROM parties WHERE host_id IS NULL AND status = 'CANCELLED'")).isOne();
    }

    @Test
    void deletesTheirFriendRequestsBothWays() {
        addPlayer("alice");
        addPlayer("bob");
        addPlayer("carol");
        jdbc.update("""
                INSERT INTO friend_requests (sender_id, recipient_id)
                SELECT x.id, y.id FROM players x, players y
                WHERE (x.firebase_uid, y.firebase_uid) IN (('alice', 'bob'), ('carol', 'alice'), ('bob', 'carol'))
                """);

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM friend_requests")).isOne();
    }

    @Test
    void deletesTheirPracticeDrillsAndLessons() {
        addPlayer("alice");
        addPlayer("bob");
        long drill = jdbc.queryForObject("""
                INSERT INTO drills (puzzle_id, step, strategy, board, notes, empty_cells, engine_version)
                VALUES (?, 0, 'NAKED_PAIR', ?, '0', 50, 'test') RETURNING id
                """, Long.class, puzzle.getId(), TestPuzzles.GIVENS);
        for (String uid : new String[]{"alice", "bob"}) {
            jdbc.update("""
                    INSERT INTO drill_attempts (player_id, drill_id, strategy, started_at)
                    SELECT id, ?, 'NAKED_PAIR', now() FROM players WHERE firebase_uid = ?
                    """, drill, uid);
            jdbc.update("INSERT INTO lesson_completions (player_id, strategy, completed_at) SELECT id, 'NAKED_PAIR', now() FROM players WHERE firebase_uid = ?", uid);
        }

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM drill_attempts")).isOne();
        assertThat(count("SELECT count(*) FROM lesson_completions")).isOne();
        assertThat(count("SELECT count(*) FROM drills")).as("drills belong to puzzles, not players").isOne();
    }

    @Test
    void deletesTheirAnalyticsEvents() {
        addPlayer("alice");
        addPlayer("bob");
        jdbc.update("INSERT INTO events (player_id, type) SELECT id, 'share' FROM players");

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM events")).isOne();
        assertThat(count("SELECT count(*) FROM events e JOIN players p ON p.id = e.player_id WHERE p.firebase_uid = 'bob'")).isOne();
    }

    @Test
    void deletesTheirSupporterCodeAndKofiPayments() {
        addPlayer("alice");
        addPlayer("bob");
        jdbc.update("INSERT INTO supporter_codes (player_id, code, expires_at) SELECT id, 'PI-' || firebase_uid, now() + interval '1 day' FROM players");
        jdbc.update("INSERT INTO kofi_payments (transaction_id, player_id) SELECT 'tx-' || firebase_uid, id FROM players");
        jdbc.update("INSERT INTO kofi_payments (transaction_id) VALUES ('tx-unlinked')");

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM supporter_codes")).isOne();
        assertThat(count("SELECT count(*) FROM kofi_payments WHERE transaction_id IN ('tx-bob', 'tx-unlinked')")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM kofi_payments")).isEqualTo(2);
    }

    @Test
    void leavesNothingInAnyTableThatPointsAtPlayers() {
        addPlayer("alice");
        long alice = jdbc.queryForObject("SELECT id FROM players", Long.class);
        PlayerRows rows = new PlayerRows(jdbc);
        rows.addTo(alice, puzzle);
        assertThat(rows.columnsWith(alice)).as("PlayerRows has a row for each").isEqualTo(rows.columns());

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(rows.columnsWith(alice)).isEmpty();
        assertThat(count("SELECT count(*) FROM players WHERE id = ?", alice)).isZero();
        assertThat(count("SELECT count(*) FROM attempt_placements")).as("their solve logs go too").isZero();
    }

    @Test
    void leavesOtherPlayersAlone() {
        solve("alice");
        solve("bob");
        solve("carol");
        befriend("bob", "carol");

        assertThat(delete("alice")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(count("SELECT count(*) FROM players")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM attempts")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM friendships")).isEqualTo(2);
    }

    @Test
    void succeedsWhenThereIsNoPlayer() {
        assertThat(delete("nobody")).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(delete("nobody")).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(count("SELECT count(*) FROM players")).isZero();
    }

    @Test
    void theSameSignInStartsOverAsANewPlayer() {
        solve("alice");
        long before = jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = 'alice'", Long.class);

        delete("alice");

        assertThat(mvc.get().uri("/api/players/me").with(player("alice")))
                .hasStatusOk()
                .bodyJson().extractingPath("$.displayName").isNull();
        assertThat(jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = 'alice'", Long.class)).isNotEqualTo(before);
    }

    @Test
    void needsSignIn() {
        assertThat(mvc.delete().uri("/api/players/me")).hasStatus(HttpStatus.UNAUTHORIZED);
    }
}
