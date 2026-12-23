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
import dev.noahheller.pidokuengine.searching.SolverSearchState;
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
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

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
        return solve(uid, placements, List.of());
    }

    private long solve(String uid, List<List<Long>> placements, List<Long> hints) {
        long id = start(uid);
        Map<String, Object> body = new HashMap<>();
        body.put("grid", SOLUTION);
        body.put("mistakes", 0);
        body.put("placements", placements);
        body.put("hints", hints);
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
        assertThat(stuck.get("thresholdMs").asLong()).isEqualTo(30_000);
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

    /** The route with three minutes before its first digit. */
    private static List<List<Long>> slowStart() {
        return ROUTE.stream().map(p -> List.of(p.get(0) + 175_000, p.get(1), p.get(2))).toList();
    }

    /** Notes in every empty cell of the board, from 0:05 to 2:55. */
    private static List<List<Long>> notesPass() {
        List<Long> cells = new ArrayList<>();
        for (long cell = 0; cell < 81; cell++) if (GIVENS[(int) cell] == 0) cells.add(cell);
        List<List<Long>> notes = new ArrayList<>();
        for (int i = 0; i < cells.size(); i++) {
            notes.add(List.of(i == cells.size() - 1 ? 175_000 : Math.min(5_000 + i * 2_000L, 175_000), cells.get(i), 1L << 2 | 1L << 3));
        }
        return notes;
    }

    /** The breakdown's {@code yours} for a body with just these fields: a POST that leaves something out isn't one that sends it empty. */
    private JsonNode compare(String uid, Map<String, Object> body) throws Exception {
        MvcTestResult result = mvc.post().uri("/api/puzzles/{code}/breakdown", puzzle.getShareCode()).with(player(uid))
                .contentType(MediaType.APPLICATION_JSON).content(JSON.writeValueAsString(body)).exchange();
        assertThat(result).hasStatusOk();
        return JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("yours");
    }

    private static Map<String, Object> log(List<List<Long>> placements) {
        return new HashMap<>(Map.of("placements", placements, "hints", List.of()));
    }

    private static Map<String, Object> log(List<List<Long>> placements, String field, Object value) {
        Map<String, Object> body = log(placements);
        body.put(field, value);
        return body;
    }

    private String notesPasses() {
        return jdbc.queryForObject("SELECT notes_passes::text FROM attempt_placements", String.class);
    }

    private String notStuck() {
        return jdbc.queryForObject("SELECT not_stuck::text FROM attempt_placements", String.class);
    }

    /** What another device gets: from the account, with no log and nothing to say. */
    private JsonNode elsewhere(String uid) throws Exception {
        return breakdown(uid, null).get("yours");
    }

    private void aSupporterSolves(String uid, List<List<Long>> placements) {
        start(uid);
        makeSupporter(uid);
        solve(uid, placements);
    }

    @Test
    void whenASupporterFilledInNotesIsKeptWithTheSolveButNotTheNotes() throws Exception {
        aSupporterSolves("alice", slowStart());
        // Nobody has said yet: on another device it looks like being stuck, and it says it can't tell.
        assertThat(notesPasses()).isNull();
        assertThat(elsewhere("alice").get("stuck").get("count").asInt()).isOne();
        assertThat(elsewhere("alice").get("notesKnown").asBoolean()).isFalse();

        // The result screen sends the log with its notes.
        JsonNode here = compare("alice", log(slowStart(), "notes", notesPass()));
        assertThat(here.get("kept").asBoolean()).isTrue();
        assertThat(here.get("notesKnown").asBoolean()).isTrue();
        assertThat(notesPasses()).isEqualTo("[[5000, 175000]]");
        assertThat(notStuck()).isNull();
        // Nothing else of the notes is anywhere in the row.
        assertThat(jdbc.queryForList("SELECT column_name FROM information_schema.columns WHERE table_name = 'attempt_placements'", String.class))
                .containsExactlyInAnyOrder("attempt_id", "placements", "hints", "created_at", "notes_passes", "not_stuck");

        JsonNode there = elsewhere("alice");
        assertThat(there.get("source").asString()).isEqualTo("account");
        assertThat(there.get("notesKnown").asBoolean()).isTrue();
        assertThat(there.get("notesPasses")).isEqualTo(here.get("notesPasses"));
        assertThat(there.get("notesPasses").size()).isOne();
        assertThat(there.get("stuck").get("count").asInt()).isZero();
    }

    @Test
    void takingNoNotesIsKnownButNotesThatDidntComeOrDontCheckOutArent() throws Exception {
        aSupporterSolves("alice", slowStart());
        // Left out (cut short in the browser, or an older one), too many, or backwards in time.
        compare("alice", log(slowStart()));
        compare("alice", log(slowStart(), "notes", Collections.nCopies(4_001, List.of(1L, notesPass().getFirst().get(1), 4L))));
        assertThat(compare("alice", log(slowStart(), "notes", List.of(List.of(9L, 0L, 4L), List.of(1L, 0L, 4L)))).get("notesKnown").asBoolean()).isFalse();
        assertThat(notesPasses()).isNull();

        // None at all: known, and there were no passes.
        assertThat(compare("alice", log(slowStart(), "notes", List.of())).get("notesKnown").asBoolean()).isTrue();
        assertThat(notesPasses()).isEqualTo("[]");
        assertThat(elsewhere("alice").get("notesKnown").asBoolean()).isTrue();
        assertThat(elsewhere("alice").get("stuck").get("count").asInt()).isOne();

        // What's known stays when a later request can't tell.
        compare("alice", log(slowStart(), "notes", notesPass()));
        JsonNode without = compare("alice", log(slowStart()));
        assertThat(notesPasses()).isEqualTo("[[5000, 175000]]");
        assertThat(without.get("source").asString()).isEqualTo("device");
        assertThat(without.get("stuck").get("count").asInt()).as("the kept pass counts for the same solve sent without its notes").isZero();
    }

    @Test
    void whatTheyWerentStuckAtIsKeptUntilTheyTakeItBack() throws Exception {
        aSupporterSolves("alice", slowStart());
        long first = slowStart().getFirst().get(0);
        long second = slowStart().get(1).get(0);
        assertThat(elsewhere("alice").get("notStuck").isEmpty()).isTrue();

        // Marked on a device with no log of its own, so there's nothing but the times to send. In any order.
        JsonNode marked = compare("alice", Map.of("notStuck", List.of(second, first, first)));
        assertThat(marked.get("source").asString()).isEqualTo("account");
        assertThat(marked.get("kept").asBoolean()).isTrue();
        assertThat(marked.get("stuck").get("count").asInt()).isZero();
        assertThat(notStuck()).isEqualTo("[%d, %d]".formatted(first, second));
        assertThat(notesPasses()).as("nothing said about the notes").isNull();

        // Another device: left out there too, and sent so it can be put back.
        assertThat(elsewhere("alice").get("stuck").get("count").asInt()).isZero();
        assertThat(elsewhere("alice").get("notStuck").size()).isEqualTo(2);
        // The device they solved on, with nothing to say, doesn't undo it.
        assertThat(compare("alice", log(slowStart())).get("stuck").get("count").asInt()).isZero();
        assertThat(notStuck()).isEqualTo("[%d, %d]".formatted(first, second));

        // Put back, from the device with the log.
        JsonNode putBack = compare("alice", log(slowStart(), "takenBack", List.of(first, second)));
        assertThat(putBack.get("stuck").get("count").asInt()).isOne();
        assertThat(putBack.get("notStuck").isEmpty()).isTrue();
        assertThat(notStuck()).isEqualTo("[]");
        assertThat(elsewhere("alice").get("stuck").get("count").asInt()).isOne();
    }

    /** Each says only what's new, so neither has to have seen the other's. */
    @Test
    void oneDevicesMarksDontUndoAnothers() throws Exception {
        aSupporterSolves("alice", slowStart());
        long first = slowStart().getFirst().get(0), second = slowStart().get(1).get(0), third = slowStart().get(2).get(0);
        compare("alice", Map.of("notStuck", List.of(second)));
        // The laptop, offline until now, hasn't seen the phone's.
        assertThat(compare("alice", log(slowStart(), "notStuck", List.of(first))).get("notStuck").size()).isEqualTo(2);
        assertThat(notStuck()).isEqualTo("[%d, %d]".formatted(first, second));
        // Taking back one it knows of, while the other device added a third.
        compare("alice", Map.of("notStuck", List.of(third)));
        JsonNode yours = compare("alice", log(slowStart(), "takenBack", List.of(first)));
        assertThat(yours.get("notStuck").valueStream().map(JsonNode::asLong)).containsExactly(second, third);
        assertThat(notStuck()).isEqualTo("[%d, %d]".formatted(second, third));
        // Nothing to say, said as an empty list: nothing changes.
        compare("alice", Map.of("notStuck", List.of(), "takenBack", List.of()));
        assertThat(notStuck()).isEqualTo("[%d, %d]".formatted(second, third));
    }

    @Test
    void marksThatDontCheckOutAreIgnoredAndTakeNothingBack() throws Exception {
        aSupporterSolves("alice", slowStart());
        long first = slowStart().getFirst().get(0);
        compare("alice", Map.of("notStuck", List.of(first)));

        List<Long> withNull = new ArrayList<>(List.of(first));
        withNull.add(null);
        for (List<Long> bad : List.of(withNull, Collections.nCopies(401, first), List.of(-1L), List.of(first + 1), List.of(Long.MAX_VALUE))) {
            JsonNode yours = compare("alice", Map.of("notStuck", bad));
            assertThat(yours.get("stuck").get("count").asInt()).isZero();
            assertThat(notStuck()).isEqualTo("[%d]".formatted(first));
        }
        compare("alice", Map.of("takenBack", List.of(first + 1)));
        compare("alice", Map.of("takenBack", withNull));
        assertThat(notStuck()).isEqualTo("[%d]".formatted(first));
        // One that isn't a digit's time goes; the rest stands.
        compare("alice", Map.of("notStuck", List.of(5L, first)));
        assertThat(notStuck()).isEqualTo("[%d]".formatted(first));
    }

    @Test
    void anotherSolveThanTheKeptOneTakesNoMarksAndGetsNone() throws Exception {
        aSupporterSolves("alice", slowStart());
        long first = slowStart().getFirst().get(0);
        compare("alice", log(slowStart(), "notStuck", List.of(first)));

        // A browser with an older solve of the puzzle: a second slower, so its first digit isn't the kept one's.
        List<List<Long>> older = slowStart().stream().map(p -> List.of(p.get(0) + 1_000, p.get(1), p.get(2))).toList();
        Map<String, Object> body = log(older, "notes", notesPass());
        body.put("takenBack", List.of(older.getFirst().get(0)));
        JsonNode yours = compare("alice", body);
        assertThat(yours.get("kept").asBoolean()).isFalse();
        assertThat(yours.get("notStuck").isEmpty()).isTrue();
        assertThat(notesPasses()).isNull();
        assertThat(notStuck()).isEqualTo("[%d]".formatted(first));
        // Its own marks still count, for that answer.
        assertThat(compare("alice", log(older)).get("stuck").get("count").asInt()).isOne();
        assertThat(compare("alice", log(older, "notStuck", List.of(older.getFirst().get(0)))).get("stuck").get("count").asInt()).isZero();
        assertThat(notStuck()).isEqualTo("[%d]".formatted(first));
    }

    @Test
    void aSolveSentAgainKeepsItsMarksAndANewOneStartsWithoutAny() throws Exception {
        start("alice");
        makeSupporter("alice");
        long id = solve("alice", slowStart());
        Map<String, Object> body = log(slowStart(), "notes", notesPass());
        body.put("notStuck", List.of(slowStart().getFirst().get(0)));
        compare("alice", body);
        String passes = notesPasses(), marked = notStuck();
        assertThat(passes).isNotNull();
        assertThat(marked).isNotNull();

        // Resent, as after a dropped connection.
        Map<String, Object> resend = log(slowStart());
        resend.put("grid", SOLUTION);
        resend.put("mistakes", 0);
        assertThat(mvc.post().uri("/api/attempts/{id}/complete", id).with(player("alice")).contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(resend)).exchange()).hasStatusOk();
        assertThat(notesPasses()).isEqualTo(passes);
        assertThat(notStuck()).isEqualTo(marked);
        // With another log for the same attempt, they'd be about something else.
        resend.put("placements", ROUTE);
        assertThat(mvc.post().uri("/api/attempts/{id}/complete", id).with(player("alice")).contentType(MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(resend)).exchange()).hasStatusOk();
        assertThat(notesPasses()).isNull();
        assertThat(notStuck()).isNull();

        compare("alice", log(ROUTE, "notes", List.of()));
        assertThat(notesPasses()).isEqualTo("[]");
        solve("alice", ROUTE);
        assertThat(kept()).isOne();
        assertThat(notesPasses()).isNull();
    }

    @Test
    void nothingIsKeptWithoutASupporterBadge() throws Exception {
        solve("bob", slowStart());
        Map<String, Object> body = log(slowStart(), "notes", notesPass());
        body.put("notStuck", List.of(slowStart().getFirst().get(0)));
        JsonNode yours = compare("bob", body);
        assertThat(yours.get("kept").asBoolean()).isFalse();
        assertThat(yours.get("notStuck").isNull()).isTrue();
        assertThat(kept()).isZero();

        // Nor once a supporter's has run out, though their solve is still there.
        aSupporterSolves("alice", slowStart());
        jdbc.update("UPDATE players SET supporter_until = now() - interval '1 day' WHERE firebase_uid = 'alice'");
        assertThat(compare("alice", body).get("kept").asBoolean()).isFalse();
        assertThat(kept()).isOne();
        assertThat(notesPasses()).isNull();
        assertThat(notStuck()).isNull();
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
        // What it needed is still credited, and checked against the notes.
        assertThat(withNotes.get(opened).get("found")).isEqualTo(moves.get(opened).get("found"));

        // Notes that don't check out (time going backwards) are dropped: the digits alone again.
        List<List<Long>> backwards = new ArrayList<>(notes);
        backwards.add(List.of(0L, 0L, 0L));
        assertThat(breakdown("alice", ROUTE, List.of(), backwards).get("yours").get("moves").get(opened).get("direct").asBoolean()).isFalse();
        // And they never go with the account's log: without a log sent, nothing to go with.
        assertThat(breakdown("alice", null).get("yours").get("moves").get(opened).get("direct").asBoolean()).isFalse();
    }

    @Test
    void eachMoveSaysWhatTheNotesBackUpAndWhyADigitWasWrong() throws Exception {
        // A digit its row already has, then a guess, then an erase, in the cell of the first digit that needed an elimination.
        start("alice");
        makeSupporter("alice");
        solve("alice", ROUTE);
        JsonNode plain = breakdown("alice", ROUTE).get("yours").get("moves");
        int needing = 0;
        while (plain.get(needing).get("found").isEmpty() || !plain.get(needing).get("strategy").equals(plain.get(needing).get("found").get(0))) needing++;
        JsonNode needed = plain.get(needing);
        int cell = needed.get("cell").asInt();
        int[] board = GIVENS.clone();
        for (List<Long> p : ROUTE.subList(0, needing)) board[p.get(1).intValue()] = p.get(2).intValue();
        int candidates = SolverSearchState.from(new PidokuRules(9), Grids.toGrid(board, 9)).candidateMask(cell / 9, cell % 9);
        long guess = 0, slip = 0;
        for (int d : new int[]{2, 3, 4, 6, 9}) {
            boolean inRow = false;
            for (int c = 0; c < 9; c++) inRow |= board[cell / 9 * 9 + c] == d;
            if (inRow) slip = d;
        }
        for (int d = 1; d <= 9; d++) if ((candidates & (1 << d)) != 0 && d != SOLUTION[cell]) guess = d;
        assertThat(slip).isPositive();
        assertThat(guess).isPositive();
        long t = ROUTE.get(needing).get(0);
        List<List<Long>> log = new ArrayList<>(ROUTE);
        log.addAll(needing, List.of(List.of(t - 3_000, (long) cell, slip), List.of(t - 2_000, (long) cell, guess), List.of(t - 1_000, (long) cell, 0L)));
        // Notes that still hold what the elimination cleared, and some in the digit's cell.
        Map<Long, Long> masks = new TreeMap<>();
        for (JsonNode c : needed.get("removed").get(0)) masks.merge(c.get("cell").asLong(), 1L << c.get("digit").asInt() | 1L << SOLUTION[c.get("cell").asInt()], (a, b) -> a | b);
        masks.merge((long) cell, 1L << SOLUTION[cell], (a, b) -> a | b);
        List<List<Long>> notes = masks.entrySet().stream().map(e -> List.of(t - 4_000, e.getKey(), e.getValue())).toList();
        boolean guessNoted = (masks.get((long) cell) & (1L << guess)) != 0;
        String strategy = needed.get("strategy").asString();

        // This device's log with its notes: what they showed, and whether they'd ruled the guess out.
        JsonNode moves = breakdown("alice", log, List.of(), notes).get("yours").get("moves");
        JsonNode slipped = moves.get(needing), guessed = moves.get(needing + 1), right = moves.get(needing + 3);
        assertThat(slipped.get("mistake").get("why").asString()).isEqualTo("slip");
        assertThat(slipped.get("mistake").get("clash").get("type").asString()).isEqualTo("row");
        assertThat(slipped.get("mistake").get("clash").get("index").asInt()).isEqualTo(cell / 9);
        assertThat(slipped.get("mistake").get("againstNotes").asBoolean()).isFalse();
        assertThat(slipped.get("check").isNull()).isTrue();
        assertThat(moves.get(needing + 2).get("mistake").isNull()).as("an erase").isTrue();
        assertThat(guessed.get("mistake").get("why").asString()).isEqualTo("guess");
        assertThat(guessed.get("mistake").get("clash").isNull()).isTrue();
        assertThat(right.get("mistake").isNull()).isTrue();
        assertThat(right.get("check").get("credited").isEmpty()).isTrue();
        assertThat(right.get("check").get("unshown").asString()).isEqualTo(strategy);
        assertThat(right.get("check").get("tried").asLong()).isEqualTo(guess);
        // Out of sight under the slip, the notes say nothing of the guess; written into an empty cell, they do.
        assertThat(guessed.get("mistake").get("againstNotes").asBoolean()).isFalse();
        List<List<Long>> onlyGuess = new ArrayList<>(log);
        onlyGuess.remove(needing);
        assertThat(breakdown("alice", onlyGuess, List.of(), notes).get("yours").get("moves").get(needing).get("mistake").get("againstNotes").asBoolean())
                .isEqualTo(!guessNoted);

        // Without notes, on this device or from the account: slip and guess all the same, nothing about notes.
        assertWithoutNotes(breakdown("alice", log).get("yours"), "device", needing, guess);
        jdbc.update("DELETE FROM attempt_placements");
        solve("alice", log);
        assertWithoutNotes(breakdown("alice", null).get("yours"), "account", needing, guess);
    }

    private static void assertWithoutNotes(JsonNode yours, String source, int needing, long guess) {
        assertThat(yours.get("source").asString()).isEqualTo(source);
        JsonNode moves = yours.get("moves");
        assertThat(moves.get(needing).get("mistake").get("why").asString()).isEqualTo("slip");
        assertThat(moves.get(needing + 1).get("mistake").get("why").asString()).isEqualTo("guess");
        assertThat(moves.get(needing + 1).get("mistake").get("againstNotes").asBoolean()).isFalse();
        JsonNode check = moves.get(needing + 3).get("check");
        assertThat(check.get("credited").isEmpty()).isTrue();
        assertThat(check.get("unshown").isNull()).isTrue();
        assertThat(check.get("tried").asLong()).isEqualTo(guess);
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
        assertThat(yours.get("otherTips").isNull()).isTrue();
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
        // The teaser doesn't pick out the hinted digit, and its tip isn't among those for the player's own.
        assertThat(yours.get("longestThink").get("thinkMs").asLong()).isEqualTo(5_000);
        assertThat(yours.get("tips").isEmpty()).isTrue();
        assertThat(yours.get("otherTips").size()).isOne();
        assertThat(yours.get("hints").size()).isEqualTo(2);
        // But it is where they got stuck: a hint got them going.
        JsonNode moments = yours.get("stuck").get("moments");
        assertThat(moments.size()).isOne();
        assertThat(moments.get(0).get("move").asInt()).isEqualTo(2);
        assertThat(moments.get(0).get("unstuck").asString()).isEqualTo("hint");
    }

    @Test
    void momentsThatEndedInAHintOrAWrongDigitGetABoardApartFromThePlayersOwn() throws Exception {
        // A digit the board still allows in the cell of one of the solver's digits, from the sixth on.
        int guessAt = 5;
        long wrong = 0;
        for (; wrong == 0; guessAt++) wrong = wrongCandidate(guessAt);
        guessAt--;
        // Two minutes before a wrong digit (put right 5 s later), 90 s before a hinted digit, a minute
        // before two of their own: only the first of those is among the three longest.
        List<List<Long>> log = new ArrayList<>();
        List<Long> hints = new ArrayList<>();
        long shift = 0;
        for (int i = 0; i < ROUTE.size(); i++) {
            List<Long> p = ROUTE.get(i);
            shift += i == 1 || i == 4 ? 60_000 : i == 2 ? 90_000 : i == guessAt ? 120_000 : 0;
            long t = p.get(0) + shift;
            if (i == 2) hints.add(t - 5_000);
            if (i == guessAt) {
                log.add(List.of(t, p.get(1), wrong));
                shift += 5_000;
                t += 5_000;
            }
            log.add(List.of(t, p.get(1), p.get(2)));
        }
        start("alice");
        makeSupporter("alice");
        solve("alice", log, hints);

        // From the device's log and from the one kept (which has no notes), the same.
        for (JsonNode yours : List.of(breakdown("alice", log, hints).get("yours"), breakdown("alice", null).get("yours"))) {
            assertThat(yours.get("tips").size()).isOne();
            assertThat(yours.get("tips").get(0).get("move").asInt()).isEqualTo(1);
            JsonNode others = yours.get("otherTips");
            assertThat(others.size()).isEqualTo(2);
            JsonNode guess = others.get(0);
            JsonNode hinted = others.get(1);
            assertThat(guess.get("move").asInt()).isEqualTo(guessAt);
            assertThat(hinted.get("move").asInt()).isEqualTo(2);
            int cell = ROUTE.get(guessAt).get(1).intValue();
            assertThat(guess.get("board").get(cell).asInt()).isZero();
            assertThat(guess.get("sameCell").asBoolean()).isFalse();
            assertThat(guess.get("easier").asBoolean()).isFalse();
            for (JsonNode answer : guess.get("answers")) {
                if (answer.get("cell").asInt() == cell) assertThat(answer.get("digit").asLong()).isNotEqualTo(wrong);
            }
            assertThat(hinted.get("board").get(ROUTE.get(2).get(1).intValue()).asInt()).isZero();
            assertThat(hinted.get("sameCell").asBoolean()).isTrue();
            assertThat(hinted.get("answers").isEmpty()).isFalse();
        }
    }

    /** A digit other than the right one the board still allows in the cell of digit {@code i} of the route, just before it; 0 for none. */
    private static long wrongCandidate(int i) {
        int[] board = GIVENS.clone();
        for (List<Long> p : ROUTE.subList(0, i)) board[p.get(1).intValue()] = p.get(2).intValue();
        int cell = ROUTE.get(i).get(1).intValue();
        int left = SolverSearchState.from(new PidokuRules(9), Grids.toGrid(board, 9)).candidateMask(cell / 9, cell % 9) & ~(1 << SOLUTION[cell]);
        return left == 0 ? 0 : Integer.numberOfTrailingZeros(left);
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
