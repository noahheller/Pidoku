package dev.noahheller.pidoku.pidokuapi.solvelog;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Solve logs: kept with a supporter's completion, used by the breakdown's "Your solve", deleted
 * with the account and pruned by the nightly job. A log that doesn't check out never costs the solve.
 */
@AutoConfigureMockMvc
class SolveLogTest extends IntegrationTest {

    private static final int[] GIVENS = Grids.toCells(TestPuzzles.GIVENS);
    private static final int[] SOLUTION = Grids.toCells(TestPuzzles.SOLUTION);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    /** The solver's route as a player's: its digits, one every 5 seconds. */
    private static final List<List<Long>> ROUTE = route();

    @Autowired
    MockMvcTester mvc;

    @Autowired
    PuzzleService puzzleService;

    @Autowired
    SolveLogService solveLogs;

    Puzzle puzzle;

    @BeforeEach
    void storePuzzle() {
        puzzle = puzzleService.store(TestPuzzles.generated(Difficulty.MEDIUM), PuzzleSource.POOL);
    }

    private static List<List<Long>> route() {
        List<List<Long>> placements = new ArrayList<>();
        long t = 0;
        for (SolveWalkthrough.WalkStep step : SolveWalkthrough.of(new PidokuRules(9), Grids.toGrid(GIVENS, 9)).steps()) {
            if (!step.isPlacement()) continue;
            Explanation e = step.explanation();
            t += 5_000;
            placements.add(List.of(t, (long) (e.cell().getRow() * 9 + e.cell().getCol()), (long) e.digit()));
        }
        return placements;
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

    /** Solves the puzzle, sending the log; returns the attempt id. */
    private long solve(String uid, List<List<Long>> placements) {
        long id = start(uid);
        Map<String, Object> body = new HashMap<>();
        body.put("grid", SOLUTION);
        body.put("mistakes", 0);
        body.put("placements", placements);
        body.put("hints", List.of());
        assertThat(mvc.post().uri("/api/attempts/{id}/complete", id).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(body))
                .exchange()).hasStatusOk();
        return id;
    }

    private void makeSupporter(String uid) {
        jdbc.update("UPDATE players SET supporter_since = now() WHERE firebase_uid = ?", uid);
    }

    private int kept() {
        return jdbc.queryForObject("SELECT count(*) FROM attempt_placements", Integer.class);
    }

    private JsonNode breakdown(String uid, List<List<Long>> placements) throws Exception {
        return breakdown(uid, placements, List.of());
    }

    private JsonNode breakdown(String uid, List<List<Long>> placements, List<Long> hints) throws Exception {
        return breakdown(uid, placements, hints, List.of());
    }

    private JsonNode breakdown(String uid, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes) throws Exception {
        return breakdown(uid, placements, hints, notes, List.of());
    }

    private JsonNode breakdown(String uid, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes, List<Long> notStuck)
            throws Exception {
        MvcTestResult result = placements == null
                ? mvc.get().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).with(player(uid)).exchange()
                : mvc.post().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).with(player(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(Map.of("placements", placements, "hints", hints, "notes", notes, "notStuck", notStuck)))
                        .exchange();
        assertThat(result).hasStatusOk();
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    void aSupportersLogIsKeptAndComparedFromTheirAccount() throws Exception {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        assertThat(kept()).isOne();

        // Another device: no log sent, so it comes from the account.
        JsonNode yours = breakdown("alice", null).get("yours");
        assertThat(yours.get("source").asString()).isEqualTo("account");
        assertThat(yours.get("partial").asBoolean()).isFalse();
        assertThat(yours.get("complete").asBoolean()).isTrue();
        JsonNode moves = yours.get("moves");
        assertThat(moves.size()).isEqualTo(ROUTE.size());
        for (JsonNode move : moves) {
            assertThat(move.get("correct").asBoolean()).isTrue();
            assertThat(move.get("strategy").isNull()).isFalse();
            assertThat(move.get("thinkMs").asLong()).isEqualTo(5_000);
        }
        assertThat(yours.get("longestThink").get("thinkMs").asLong()).isEqualTo(5_000);
        // Every digit has the single that placed it; an even solve has no tips.
        for (JsonNode move : moves) assertThat(move.get("placedBy").isNull()).isFalse();
        assertThat(yours.get("tips").isEmpty()).isTrue();
        // Nowhere stuck.
        JsonNode stuck = yours.get("stuck");
        assertThat(stuck.get("count").asInt()).isZero();
        assertThat(stuck.get("longest").isNull()).isTrue();
        assertThat(stuck.get("moments").isEmpty()).isTrue();
        assertThat(stuck.get("thresholdMs").asLong()).isEqualTo(15_000);
        assertThat(yours.get("notesPasses").isEmpty()).isTrue();
    }

    @Test
    void aNotesPassIsntStuckAndThePlayersWordWins() throws Exception {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        // Three minutes before the first digit, filling in notes from 0:05 to 2:55.
        List<List<Long>> slow = new ArrayList<>(ROUTE);
        for (int i = 0; i < slow.size(); i++) {
            List<Long> p = slow.get(i);
            slow.set(i, List.of(p.get(0) + 175_000, p.get(1), p.get(2)));
        }
        List<List<Long>> notes = new ArrayList<>();
        long t = 5_000;
        for (int cell = 0; cell < 81; cell++) {
            if (GIVENS[cell] != 0) continue;
            notes.add(List.of(Math.min(t, 175_000), (long) cell, 0b1111111110L & ~(1L << 7) & ~(1L << 8)));
            t += 2_000;
        }
        notes.set(notes.size() - 1, List.of(175_000L, notes.getLast().get(1), notes.getLast().get(2)));
        JsonNode yours = breakdown("alice", slow, List.of(), notes).get("yours");
        assertThat(yours.get("notesPasses").size()).isOne();
        assertThat(yours.get("notesPasses").get(0).get("move").asInt()).isZero();
        assertThat(yours.get("stuck").get("count").asInt()).isZero();

        // Without the notes it's stuck, unless the player says it wasn't.
        assertThat(breakdown("alice", slow).get("yours").get("stuck").get("count").asInt()).isOne();
        JsonNode corrected = breakdown("alice", slow, List.of(), List.of(), List.of(slow.getFirst().get(0))).get("yours");
        assertThat(corrected.get("stuck").get("count").asInt()).isZero();
        assertThat(corrected.get("tips").isEmpty()).isTrue();
    }

    @Test
    void aSupportersLongThinkGetsATip() throws Exception {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        List<List<Long>> slow = new ArrayList<>(ROUTE);
        for (int i = 4; i < slow.size(); i++) {
            List<Long> p = slow.get(i);
            slow.set(i, List.of(p.get(0) + 90_000, p.get(1), p.get(2)));
        }

        JsonNode tips = breakdown("alice", slow).get("yours").get("tips");
        assertThat(tips.size()).isOne();
        JsonNode tip = tips.get(0);
        assertThat(tip.get("move").asInt()).isEqualTo(4);
        // Following the solver, the easiest move then is the digit they went on to write.
        assertThat(tip.get("sameCell").asBoolean()).isTrue();
        assertThat(tip.get("step").get("text").asString()).isNotBlank();
        assertThat(tip.get("step").get("cell").asLong()).isEqualTo(slow.get(4).get(1));
        // The board to try it on, and every single that counts as finding it.
        assertThat(tip.get("board").size()).isEqualTo(81);
        assertThat(tip.get("board").get(slow.get(4).get(1).intValue()).asInt()).isZero();
        boolean ownMove = false;
        for (JsonNode answer : tip.get("answers")) {
            assertThat(answer.get("eliminations").isNull()).isTrue();
            ownMove |= answer.get("cell").asLong() == slow.get(4).get(1) && answer.get("digit").asLong() == slow.get(4).get(2);
        }
        assertThat(ownMove).isTrue();
    }

    @Test
    void eachMoveSaysWhatTheBoardOfferedAndTheNotesSentCount() throws Exception {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        // The solver's digits up to its first elimination, and the digit it opens up.
        List<SolveWalkthrough.WalkStep> steps = SolveWalkthrough.of(new PidokuRules(9), Grids.toGrid(GIVENS, 9)).steps();
        int digits = 0, opened = -1;
        int[] candidates = null;
        boolean eliminated = false;
        for (SolveWalkthrough.WalkStep step : steps) {
            if (!step.isPlacement()) {
                eliminated = true;
                continue;
            }
            if (eliminated) {
                opened = digits;
                candidates = step.notes();
                break;
            }
            digits++;
        }
        assertThat(opened).isPositive();
        long t = ROUTE.get(opened).get(0);

        JsonNode moves = breakdown("alice", ROUTE).get("yours").get("moves");
        for (JsonNode move : moves) {
            assertThat(move.get("before").isNull()).isFalse();
            assertThat(move.get("before").get("easiest").asString()).isNotBlank();
        }
        assertThat(moves.get(0).get("cheapest").asBoolean()).isTrue();
        assertThat(moves.get(opened).get("direct").asBoolean()).as("on the digits alone it needs the elimination").isFalse();
        assertThat(moves.get(opened).get("before").get("options").asInt()).isZero();

        // Notes that show the elimination before that digit: on the board the player had, it's a single.
        List<List<Long>> notes = new ArrayList<>();
        for (int cell = 0; cell < 81; cell++) if (candidates[cell] != 0) notes.add(List.of(t - 1_000, (long) cell, (long) candidates[cell]));
        JsonNode withNotes = breakdown("alice", ROUTE, List.of(), notes).get("yours").get("moves");
        assertThat(withNotes.get(opened).get("direct").asBoolean()).isTrue();
        assertThat(withNotes.get(opened).get("before").get("options").asInt()).isPositive();
        // What it needed is still credited, for the browser to check against the notes.
        assertThat(withNotes.get(opened).get("found")).isEqualTo(moves.get(opened).get("found"));

        // Notes that don't check out (time going backwards) are dropped: the digits alone again.
        List<List<Long>> backwards = new ArrayList<>(notes);
        backwards.add(List.of(0L, 0L, 0L));
        assertThat(breakdown("alice", ROUTE, List.of(), backwards).get("yours").get("moves").get(opened).get("direct").asBoolean()).isFalse();
        // And they never go with the account's log: without a log sent, nothing to go with.
        assertThat(breakdown("alice", null).get("yours").get("moves").get(opened).get("direct").asBoolean()).isFalse();
    }

    @Test
    void aNonSupportersLogIsNotKeptButTheirBrowsersGetsTheLongestThink() throws Exception {
        solve("bob", ROUTE);
        assertThat(kept()).isZero();
        assertThat(breakdown("bob", null).get("yours").isNull()).isTrue();

        // A long think, then the rest: the teaser picks it out.
        List<List<Long>> slow = new ArrayList<>(ROUTE);
        List<Long> third = slow.get(2);
        for (int i = 2; i < slow.size(); i++) {
            List<Long> p = slow.get(i);
            slow.set(i, List.of(p.get(0) + 120_000, p.get(1), p.get(2)));
        }
        JsonNode yours = breakdown("bob", slow).get("yours");
        assertThat(yours.get("source").asString()).isEqualTo("device");
        assertThat(yours.get("moves").isNull()).isTrue();
        assertThat(yours.get("hints").isNull()).isTrue();
        assertThat(yours.get("tips").isNull()).isTrue();
        JsonNode think = yours.get("longestThink");
        assertThat(think.get("thinkMs").asLong()).isEqualTo(125_000);
        assertThat(think.get("cell").asLong()).isEqualTo(third.get(1));
        assertThat(think.get("strategy").asString()).isNotBlank();
        // Stuck once: how, and the way on then, but not every moment.
        JsonNode stuck = yours.get("stuck");
        assertThat(stuck.get("count").asInt()).isOne();
        assertThat(stuck.get("moments").isNull()).isTrue();
        JsonNode longest = stuck.get("longest");
        assertThat(longest.get("move").asInt()).isEqualTo(2);
        assertThat(longest.get("thinkMs").asLong()).isEqualTo(125_000);
        assertThat(longest.get("unstuck").asString()).isEqualTo("found");
        assertThat(longest.get("wayOn").asString()).isNotBlank();
        assertThat(stuck.get("eliminations").asInt()).isEqualTo(longest.get("elimination").asBoolean() ? 1 : 0);
    }

    @Test
    void aLongThinkThatEndedInAHintIsntThePlayersOwn() throws Exception {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        // Two minutes before the third digit, with two hint steps near the end of them.
        List<List<Long>> slow = new ArrayList<>(ROUTE);
        for (int i = 2; i < slow.size(); i++) {
            List<Long> p = slow.get(i);
            slow.set(i, List.of(p.get(0) + 120_000, p.get(1), p.get(2)));
        }
        long third = slow.get(2).get(0);
        JsonNode yours = breakdown("alice", slow, List.of(third - 20_000, third - 10_000)).get("yours");

        JsonNode moves = yours.get("moves");
        assertThat(moves.get(2).get("hintSteps").asInt()).isEqualTo(2);
        assertThat(moves.get(1).get("hintSteps").asInt()).isZero();
        assertThat(moves.get(3).get("hintSteps").asInt()).isZero();
        // Neither the teaser nor a tip picks out the hinted digit.
        assertThat(yours.get("longestThink").get("thinkMs").asLong()).isEqualTo(5_000);
        assertThat(yours.get("tips").isEmpty()).isTrue();
        assertThat(yours.get("hints").size()).isEqualTo(2);
        // But it is where they got stuck: a hint got them going.
        JsonNode moments = yours.get("stuck").get("moments");
        assertThat(moments.size()).isOne();
        assertThat(moments.get(0).get("move").asInt()).isEqualTo(2);
        assertThat(moments.get(0).get("unstuck").asString()).isEqualTo("hint");
    }

    @Test
    void aLogThatDoesntCheckOutIsDroppedButTheSolveIsRecorded() {
        start("alice");
        makeSupporter("alice");
        List<List<Long>> wrongEnding = new ArrayList<>(ROUTE);
        List<Long> last = wrongEnding.getLast();
        long cell = last.get(1);
        long wrong = SOLUTION[(int) cell] == 9 ? 6 : 9;
        wrongEnding.set(wrongEnding.size() - 1, List.of(last.get(0), cell, wrong));
        solve("alice", wrongEnding);

        assertThat(kept()).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM attempts WHERE completed_at IS NOT NULL", Integer.class)).isOne();

        // A given cell, or time running backwards: dropped too.
        int given = 0;
        while (GIVENS[given] == 0) given++;
        assertThat(SolveLog.parse(List.of(List.of(1_000L, (long) given, (long) SOLUTION[given])), null, puzzle)).isEmpty();
        assertThat(SolveLog.parse(List.of(ROUTE.get(1), ROUTE.get(0)), null, puzzle)).isEmpty();
        assertThat(SolveLog.parse(ROUTE, List.of(5L, 1L), puzzle)).isEmpty();
        assertThat(SolveLog.parse(ROUTE, null, puzzle)).isPresent();
    }

    @Test
    void aLogTooLongIsDroppedButTheSolveIsRecorded() {
        start("alice");
        makeSupporter("alice");
        List<List<Long>> tooLong = new ArrayList<>();
        long cell = ROUTE.getFirst().get(1);
        // Writing and erasing one cell over and over, past both the log's cap and what a request used to allow.
        for (long i = 0; i < 2_500; i++) tooLong.add(List.of(i, cell, i % 2 == 0 ? SOLUTION[(int) cell] : 0L));
        tooLong.addAll(ROUTE.stream().map(p -> List.of(p.get(0) + 2_500, p.get(1), p.get(2))).toList());
        solve("alice", tooLong);

        assertThat(kept()).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM attempts WHERE completed_at IS NOT NULL", Integer.class)).isOne();
    }

    @Test
    void aResumedMarkerIsKeptButIsNoMove() {
        List<List<Long>> resumed = new ArrayList<>(ROUTE);
        resumed.add(1, List.of(ROUTE.get(1).get(0) - 1, -1L, 0L));
        SolveLog log = SolveLog.parse(resumed, null, puzzle).orElseThrow();

        assertThat(log.placements().get(1).isResumed()).isTrue();
        assertThat(log.placementTriples()).isEqualTo(resumed);
        // Only with digit 0.
        resumed.set(1, List.of(ROUTE.get(1).get(0) - 1, -1L, 5L));
        assertThat(SolveLog.parse(resumed, null, puzzle)).isEmpty();
    }

    @Test
    void aWrongDigitFixedOnAnotherDeviceDoesntSinkTheLog() {
        // A wrong digit here, put right on another device (its sync is the resumed marker), and the
        // rest of the solve here: the cell's last logged digit is wrong, but the log stands.
        long cell = ROUTE.getFirst().get(1);
        long wrong = SOLUTION[(int) cell] == 9 ? 6 : 9;
        List<List<Long>> log = new ArrayList<>();
        log.add(List.of(1_000L, cell, wrong));
        log.add(List.of(2_000L, -1L, 0L));
        ROUTE.stream().skip(1).map(p -> List.of(p.get(0) + 2_000, p.get(1), p.get(2))).forEach(log::add);
        assertThat(SolveLog.parse(log, null, puzzle)).isPresent();

        // Without the marker the wrong digit was the last word, and the log is dropped.
        log.remove(1);
        assertThat(SolveLog.parse(log, null, puzzle)).isEmpty();
        // As is a wrong digit written after it.
        log.add(1, List.of(2_000L, -1L, 0L));
        log.add(List.of(log.getLast().get(0) + 1, cell, wrong));
        assertThat(SolveLog.parse(log, null, puzzle)).isEmpty();
    }

    @Test
    void aReplayReplacesTheLog() {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        long replay = solve("alice", ROUTE);

        assertThat(jdbc.queryForList("SELECT attempt_id FROM attempt_placements", Long.class)).containsExactly(replay);
    }

    @Test
    void deletingTheAccountDeletesTheLogs() {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);

        assertThat(mvc.delete().uri("/api/players/me").with(player("alice")).exchange()).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(kept()).isZero();
    }

    @Test
    void pruningDropsOldLogsAndLapsedSupportersSooner() {
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        start("bob");
        makeSupporter("bob");
        solve("bob", ROUTE);
        // Both kept 100 days ago; Bob's badge has since run out.
        jdbc.update("UPDATE attempt_placements SET created_at = now() - interval '100 days'");
        jdbc.update("UPDATE players SET supporter_until = now() - interval '1 day' WHERE firebase_uid = 'bob'");

        assertThat(solveLogs.prune()).isOne();
        assertThat(jdbc.queryForObject("""
                SELECT p.firebase_uid FROM attempt_placements ap JOIN attempts a ON a.id = ap.attempt_id
                JOIN players p ON p.id = a.player_id
                """, String.class)).isEqualTo("alice");

        jdbc.update("UPDATE attempt_placements SET created_at = now() - interval '366 days'");
        assertThat(solveLogs.prune()).isOne();
        assertThat(kept()).isZero();
    }
}
