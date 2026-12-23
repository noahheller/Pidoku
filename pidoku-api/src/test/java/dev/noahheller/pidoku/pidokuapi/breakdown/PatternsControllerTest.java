package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.player.PlayerRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.GeneratedPuzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

/** "Your patterns": the page's numbers from solves kept in the account, and which solves count. */
@AutoConfigureMockMvc
class PatternsControllerTest extends IntegrationTest {

    /** A puzzle (hard, seed 11) with two digits that need a naked pair each, and nothing else past the singles. */
    private static final Board PAIRS = new Board("040009010000006591002000043009000050005164000360091000600500005001000001090001034",
            "146359215153426591952115643419235156525164319361591452614513925531942561295651134");
    /** And one (seed 4) with a digit that needs an intersection removal. */
    private static final Board REMOVAL = new Board("600000040000161000000000105500040100401031020002000030000600095105400010005002004",
            "651523941549161352213954165536249151491531526152156439314615295125495613965312514");
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String NO_NOTES = "[]";

    private record Board(String givens, String solution) {

        /** The solver's digits, ten seconds apart, or {@code hardMs} for one it needed an elimination for. */
        List<List<Long>> log(long hardMs) {
            List<List<Long>> placements = new ArrayList<>();
            long t = 0;
            boolean eliminated = false;
            for (SolveWalkthrough.WalkStep step : SolveWalkthrough.of(new PidokuRules(9), Grids.toGrid(Grids.toCells(givens), 9)).steps()) {
                if (!step.isPlacement()) {
                    eliminated = true;
                    continue;
                }
                t += eliminated ? hardMs : 10_000;
                eliminated = false;
                Explanation e = step.explanation();
                placements.add(List.of(t, (long) (e.cell().getRow() * 9 + e.cell().getCol()), (long) e.digit()));
            }
            return placements;
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    @Autowired
    PatternsService patternsService;

    @Autowired
    PlayerRepository players;

    /** Each solve is an hour before the last, so the first added is the newest. */
    private int hoursAgo;

    @BeforeEach
    void supporters() {
        hoursAgo = 0;
        for (String uid : new String[]{"alice", "bob"}) {
            jdbc.update("INSERT INTO players (firebase_uid, supporter_since) VALUES (?, now())", uid);
        }
    }

    private Puzzle store(Board board, Difficulty difficulty) {
        return puzzleService.store(new GeneratedPuzzle(difficulty, 9, board.givens(), board.solution(), 92, 4.0, 6.0, 9, "NAKED_PAIR",
                Map.of("NAKED_PAIR", 2), "test", 1), PuzzleSource.POOL);
    }

    private long attempt(String uid, Puzzle puzzle) {
        return jdbc.queryForObject("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                SELECT id, ?, now() - make_interval(hours => ?), now() - make_interval(hours => ?), 3600000 FROM players WHERE firebase_uid = ? RETURNING id
                """, Long.class, puzzle.getId(), hoursAgo + 2, ++hoursAgo, uid);
    }

    /** A kept solve; returns the attempt. The notes passes and the "not stuck" times are JSON, or null for unknown. */
    private long solve(String uid, Puzzle puzzle, List<List<Long>> placements, String notesPasses, String notStuck) {
        long attempt = attempt(uid, puzzle);
        jdbc.update("""
                INSERT INTO attempt_placements (attempt_id, placements, hints, created_at, notes_passes, not_stuck)
                VALUES (?, CAST(? AS jsonb), '[]', now(), CAST(? AS jsonb), CAST(? AS jsonb))
                """, attempt, JSON.writeValueAsString(placements), notesPasses, notStuck);
        return attempt;
    }

    private long solve(String uid, Board board, long hardMs) {
        return solve(uid, store(board, Difficulty.HARD), board.log(hardMs), NO_NOTES, null);
    }

    /** Naked pairs hold them up all eight times, in four puzzles; intersection removals never do. */
    private void stuckOnPairs(String uid) {
        for (int i = 0; i < 4; i++) solve(uid, PAIRS, 240_000);
        for (int i = 0; i < 6; i++) solve(uid, REMOVAL, 10_000);
    }

    private JsonNode patterns(String uid) throws Exception {
        MvcTestResult result = mvc.get().uri("/api/players/me/patterns").with(player(uid)).exchange();
        assertThat(result).hasStatusOk();
        assertThat(result).headers().hasValue(HttpHeaders.CACHE_CONTROL, "no-store, private");
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static void assertNothing(JsonNode patterns) {
        assertThat(patterns.get("wins").isEmpty()).isTrue();
        assertThat(patterns.get("heldUpBy").isEmpty()).isTrue();
    }

    @Test
    void whatHoldsASupporterUpAndWhatDoesnt() throws Exception {
        stuckOnPairs("alice");
        JsonNode p = patterns("alice");

        assertThat(p.get("counted").asInt()).isEqualTo(10);
        assertThat(p.get("notesUnknown").asInt()).isZero();
        assertThat(p.get("unread").asInt()).isZero();
        assertThat(p.get("enough").asBoolean()).isTrue();
        assertThat(p.get("heldUpBy").size()).isOne();
        JsonNode pairs = p.get("heldUpBy").get(0);
        assertThat(pairs.get("strategy").asString()).isEqualTo("NAKED_PAIR");
        assertThat(pairs.get("times").asInt()).isEqualTo(8);
        assertThat(pairs.get("heldUp").asInt()).isEqualTo(8);
        assertThat(pairs.get("own").asInt()).isZero();
        assertThat(pairs.get("puzzles").asInt()).isEqualTo(4);
        assertThat(pairs.get("elsewhere").asDouble()).isZero();
        // The two newest, to check it against.
        List<String> newest = jdbc.queryForList("SELECT z.share_code FROM attempts a JOIN puzzles z ON z.id = a.puzzle_id ORDER BY a.completed_at DESC LIMIT 2",
                String.class);
        assertThat(pairs.get("examples").valueStream().map(e -> e.get("shareCode").asString())).containsExactlyElementsOf(newest);
        assertThat(pairs.get("examples").get(0).get("difficulty").asString()).isEqualTo("hard");
        assertThat(pairs.get("examples").get(0).get("completedAt").asString()).isNotBlank();

        assertThat(p.get("wins").size()).isOne();
        JsonNode removals = p.get("wins").get(0);
        assertThat(removals.get("strategy").asString()).isEqualTo("INTERSECTION_REMOVAL");
        assertThat(removals.get("own").asInt()).isEqualTo(6);
        assertThat(removals.get("elsewhere").isNull()).isTrue();
        assertThat(removals.get("examples").isEmpty()).isTrue();
    }

    /** What the breakdown keeps with a solve is what this page goes by: the two only meet in the database. */
    @Test
    void theBreakdownsMarksDecideWhatCounts() throws Exception {
        List<Puzzle> pairs = new ArrayList<>();
        for (int i = 0; i < 4; i++) pairs.add(store(PAIRS, Difficulty.HARD));
        List<Puzzle> removals = new ArrayList<>();
        for (int i = 0; i < 6; i++) removals.add(store(REMOVAL, Difficulty.HARD));
        for (Puzzle z : pairs) solve("alice", z, PAIRS.log(240_000), null, null);
        for (Puzzle z : removals) solve("alice", z, REMOVAL.log(10_000), null, null);
        JsonNode unknown = patterns("alice");
        assertThat(unknown.get("notesUnknown").asInt()).isEqualTo(10);
        assertNothing(unknown);

        // Their browser opens each breakdown and says they took no notes: now they count.
        for (Puzzle z : pairs) breakdown("alice", z, Map.of("placements", PAIRS.log(240_000), "hints", List.of(), "notes", List.of()));
        for (Puzzle z : removals) breakdown("alice", z, Map.of("placements", REMOVAL.log(10_000), "hints", List.of(), "notes", List.of()));
        JsonNode known = patterns("alice");
        assertThat(known.get("counted").asInt()).isEqualTo(10);
        assertThat(known.get("heldUpBy").get(0).get("strategy").asString()).isEqualTo("NAKED_PAIR");

        // "I wasn't stuck" at any of them, said on another device without the log: nothing holds them up.
        for (Puzzle z : pairs) {
            List<Long> times = new ArrayList<>();
            breakdown("alice", z, Map.of()).get("yours").get("stuck").get("moments").forEach(m -> times.add(m.get("t").asLong()));
            assertThat(times).isNotEmpty();
            breakdown("alice", z, Map.of("notStuck", times));
        }
        assertThat(patterns("alice").get("heldUpBy").isEmpty()).isTrue();
    }

    private JsonNode breakdown(String uid, Puzzle puzzle, Map<String, Object> body) throws Exception {
        MvcTestResult result = mvc.post().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON).content(JSON.writeValueAsString(body)).exchange();
        assertThat(result).hasStatusOk();
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    void itsForSupportersOnly() {
        stuckOnPairs("alice");
        jdbc.update("UPDATE players SET supporter_until = now() - interval '1 day' WHERE firebase_uid = 'alice'");
        MvcTestResult lapsed = mvc.get().uri("/api/players/me/patterns").with(player("alice")).exchange();
        assertThat(lapsed).hasStatus(HttpStatus.FORBIDDEN).bodyJson().extractingPath("$.detail").isEqualTo("Your patterns are a thank-you for supporters.");
        // Someone new, and nobody.
        assertThat(mvc.get().uri("/api/players/me/patterns").with(player("carol")).exchange()).hasStatus(HttpStatus.FORBIDDEN);
        assertThat(mvc.get().uri("/api/players/me/patterns").exchange()).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void noSolvesAndTooFewAreNotEnough() throws Exception {
        JsonNode none = patterns("alice");
        assertThat(none.get("counted").asInt()).isZero();
        assertThat(none.get("enough").asBoolean()).isFalse();
        assertNothing(none);

        solve("alice", PAIRS, 240_000);
        solve("alice", PAIRS, 240_000);
        JsonNode two = patterns("alice");
        assertThat(two.get("counted").asInt()).isEqualTo(2);
        assertThat(two.get("enough").asBoolean()).isFalse();
        assertNothing(two);
    }

    @Test
    void solvesWhoseNotesPassesArentKnownDontCount() throws Exception {
        stuckOnPairs("alice");
        jdbc.update("UPDATE attempt_placements SET notes_passes = NULL");
        JsonNode p = patterns("alice");
        assertThat(p.get("counted").asInt()).isZero();
        assertThat(p.get("notesUnknown").asInt()).isEqualTo(10);
        assertThat(p.get("enough").asBoolean()).isFalse();
        assertNothing(p);
    }

    @Test
    void examplesAreRightWithUnknownSolvesAmongThem() throws Exception {
        solve("alice", store(REMOVAL, Difficulty.HARD), REMOVAL.log(10_000), null, null);
        stuckOnPairs("alice");
        String newestPairs = jdbc.queryForObject("""
                SELECT z.share_code FROM attempts a JOIN puzzles z ON z.id = a.puzzle_id WHERE z.givens = ? ORDER BY a.completed_at DESC LIMIT 1
                """, String.class, PAIRS.givens());
        assertThat(patterns("alice").get("heldUpBy").get(0).get("examples").get(0).get("shareCode").asString()).isEqualTo(newestPairs);
    }

    @Test
    void aNotesPassIsntBeingHeldUp() throws Exception {
        // All but ten seconds before each naked pair went on filling in notes.
        List<List<Long>> log = PAIRS.log(240_000);
        List<List<Long>> passes = new ArrayList<>();
        long previous = 0;
        for (List<Long> p : log) {
            if (p.get(0) - previous > 200_000) passes.add(List.of(previous + 5_000, p.get(0) - 5_000));
            previous = p.get(0);
        }
        assertThat(passes).hasSize(2);
        for (int i = 0; i < 4; i++) solve("alice", store(PAIRS, Difficulty.HARD), log, JSON.writeValueAsString(passes), null);
        JsonNode p = patterns("alice");
        assertThat(p.get("heldUpBy").isEmpty()).isTrue();
        assertThat(p.get("wins").get(0).get("strategy").asString()).isEqualTo("NAKED_PAIR");
        assertThat(p.get("wins").get(0).get("own").asInt()).isEqualTo(8);
    }

    @Test
    void solvesPlayedWithNotesAreComparedWithEachOther() throws Exception {
        stuckOnPairs("alice");
        // The same solves, but notes were filled in for the naked pairs, by Auto notes: another way of playing.
        jdbc.update("UPDATE attempts SET auto_notes_used = true WHERE puzzle_id IN (SELECT id FROM puzzles WHERE givens = ?)", PAIRS.givens());
        assertThat(patterns("alice").get("heldUpBy").isEmpty()).isTrue();
        jdbc.update("UPDATE attempts SET auto_notes_used = true");
        assertThat(patterns("alice").get("heldUpBy").size()).isOne();
    }

    @Test
    void whatTheySaidTheyWerentStuckAtDoesntCountAgainstThem() throws Exception {
        List<List<Long>> log = PAIRS.log(240_000);
        String every = JSON.writeValueAsString(log.stream().map(List::getFirst).toList());
        for (int i = 0; i < 4; i++) solve("alice", store(PAIRS, Difficulty.HARD), log, NO_NOTES, every);
        for (int i = 0; i < 6; i++) solve("alice", REMOVAL, 10_000);
        JsonNode p = patterns("alice");
        assertThat(p.get("heldUpBy").isEmpty()).isTrue();
        assertThat(p.get("wins").size()).isEqualTo(2);
    }

    @Test
    void racesAndReplaysArentCounted() throws Exception {
        stuckOnPairs("alice");
        // One was a race, and one a puzzle solved before (not kept then).
        List<Long> attempts = jdbc.queryForList("SELECT id FROM attempts ORDER BY completed_at DESC", Long.class);
        jdbc.update("INSERT INTO parties (code, mode, host_id) SELECT 'RACE2345', 'RACE', id FROM players WHERE firebase_uid = 'alice'");
        jdbc.update("UPDATE attempts SET party_id = (SELECT id FROM parties) WHERE id = ?", attempts.get(0));
        jdbc.update("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                SELECT player_id, puzzle_id, started_at - interval '1 day', completed_at - interval '1 day', 3600000 FROM attempts WHERE id = ?
                """, attempts.get(1));
        JsonNode p = patterns("alice");
        assertThat(p.get("counted").asInt()).isEqualTo(8);
        // Naked pairs are down to two puzzles, too few.
        assertThat(p.get("heldUpBy").isEmpty()).isTrue();
    }

    @Test
    void aPlayerSeesOnlyTheirOwn() throws Exception {
        stuckOnPairs("alice");
        solve("bob", REMOVAL, 10_000);
        JsonNode bobs = patterns("bob");
        assertThat(bobs.get("counted").asInt()).isOne();
        assertThat(bobs.get("enough").asBoolean()).isFalse();
        assertThat(patterns("alice").get("counted").asInt()).isEqualTo(10);
    }

    @Test
    void aDeletedPlayersSolvesAreGone() throws Exception {
        stuckOnPairs("alice");
        assertThat(mvc.delete().uri("/api/players/me").with(player("alice")).exchange()).hasStatus(HttpStatus.NO_CONTENT);
        // The same sign-in again is a new player, and not a supporter.
        assertThat(mvc.get().uri("/api/players/me/patterns").with(player("alice")).exchange()).hasStatus(HttpStatus.FORBIDDEN);
        jdbc.update("UPDATE players SET supporter_since = now() WHERE firebase_uid = 'alice'");
        assertThat(patterns("alice").get("counted").asInt()).isZero();
    }

    @Test
    void outOfTimeItSaysHowManyWereLeftOut() {
        stuckOnPairs("alice");
        PlayerPatterns p = patternsService.forPlayer(players.findByFirebaseUid("alice").orElseThrow(), Duration.ZERO);
        assertThat(p).isEqualTo(new PlayerPatterns(0, 0, 10, false, List.of(), List.of()));
    }

    @Test
    void onlyTheLatestHundredAreRead() throws Exception {
        Puzzle first = store(REMOVAL, Difficulty.HARD);
        List<List<Long>> log = REMOVAL.log(10_000);
        solve("alice", first, log, NO_NOTES, null);
        for (int i = 0; i < 100; i++) solve("alice", store(REMOVAL, Difficulty.HARD), log, NO_NOTES, null);
        JsonNode p = patterns("alice");
        assertThat(p.get("counted").asInt() + p.get("unread").asInt()).isEqualTo(100);
    }

    /** A log kept under older rules that no longer fits its puzzle is passed over. */
    @Test
    void aLogThatDoesntCheckOutIsPassedOver() throws Exception {
        solve("alice", store(REMOVAL, Difficulty.HARD), PAIRS.log(10_000), NO_NOTES, null);
        assertThat(patterns("alice").get("counted").asInt()).isZero();
    }
}
