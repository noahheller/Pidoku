package dev.noahheller.pidoku.pidokuapi.solvelog;

import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog.Marks;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Types;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Supporters' solves, digit by digit (table {@code attempt_placements}, V22), so "Your solve" works
 * on any device. Everyone's browser keeps its own full log; the server keeps this copy only for
 * supporters, at most one per player and puzzle (the latest solve), for at most a year. With it go
 * its {@link Marks} (V30): when they filled in notes across the board and what they said they weren't
 * stuck at. Never the notes themselves.
 */
@Slf4j
@Service
public class SolveLogService {

    /** Kept this long at most. */
    static final Duration MAX_AGE = Duration.ofDays(365);
    /** Once the player is no longer a supporter, kept this long after the solve. */
    static final Duration LAPSED_AGE = Duration.ofDays(90);

    private static final TypeReference<List<List<Long>>> LISTS = new TypeReference<>() {
    };
    private static final TypeReference<List<Long>> TIMES = new TypeReference<>() {
    };

    private final JdbcClient jdbc;
    private final JsonMapper json;
    private final Clock clock;

    public SolveLogService(JdbcClient jdbc, JsonMapper json, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.clock = clock;
    }

    /**
     * Keeps the log of a solve, if the player is a supporter and the log is one the puzzle could
     * have; otherwise does nothing. It replaces the player's log of an earlier solve of the same
     * puzzle, marks and all, and is skipped if they already have one of a later solve (a completion
     * resent from the offline queue after a replay). The same solve sent again keeps its marks. Never
     * throws for a bad log: the solve it came with is recorded regardless.
     *
     * @param attemptId   the completed attempt
     * @param completedAt when it was completed
     * @param placements  as {@link SolveLog#parse} takes them; null if none were sent
     * @param hints       as {@link SolveLog#parse} takes them; may be null
     * @return whether it was kept
     */
    @Transactional
    public boolean keep(Player player, long attemptId, Puzzle puzzle, Instant completedAt,
                        List<List<Long>> placements, List<Long> hints) {
        if (placements == null || !player.isSupporter(clock.instant())) {
            return false;
        }
        Optional<SolveLog> parsed = SolveLog.parse(placements, hints, puzzle);
        if (parsed.isEmpty()) {
            log.debug("Dropped an invalid solve log for attempt {}", attemptId);
            return false;
        }
        boolean laterKept = jdbc.sql("""
                        SELECT EXISTS (SELECT 1 FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id
                                       WHERE a.player_id = :player AND a.puzzle_id = :puzzle AND a.completed_at > :completedAt)
                        """)
                .param("player", player.getId())
                .param("puzzle", puzzle.getId())
                .param("completedAt", SqlTimes.utc(completedAt))
                .query(Boolean.class).single();
        if (laterKept) {
            return false;
        }

        jdbc.sql("""
                        INSERT INTO attempt_placements AS p (attempt_id, placements, hints, created_at)
                        VALUES (:attempt, CAST(:placements AS jsonb), CAST(:hints AS jsonb), :at)
                        ON CONFLICT (attempt_id) DO UPDATE SET placements = EXCLUDED.placements, hints = EXCLUDED.hints,
                            notes_passes = CASE WHEN p.placements = EXCLUDED.placements AND p.hints = EXCLUDED.hints
                                                THEN p.notes_passes END,
                            not_stuck = CASE WHEN p.placements = EXCLUDED.placements AND p.hints = EXCLUDED.hints
                                             THEN p.not_stuck END
                        """)
                .param("attempt", attemptId)
                .param("placements", json.writeValueAsString(parsed.get().placementTriples()))
                .param("hints", json.writeValueAsString(parsed.get().hints()))
                .param("at", SqlTimes.utc(clock.instant()))
                .update();
        jdbc.sql("""
                        DELETE FROM attempt_placements p USING attempts a
                        WHERE a.id = p.attempt_id AND a.player_id = :player AND a.puzzle_id = :puzzle AND a.id <> :attempt
                        """)
                .param("player", player.getId())
                .param("puzzle", puzzle.getId())
                .param("attempt", attemptId)
                .update();
        return true;
    }

    /**
     * Keeps what's been learned of a kept solve besides its digits, if the player is a supporter and
     * {@code log} is (still) the solve kept: one replaced meanwhile, or never kept, takes no marks.
     * The "not stuck" times are changes, merged with the kept ones in the database: two devices can
     * each say something without having seen the other's.
     *
     * @param notesPasses when they filled in notes across the board, in order (empty: never); null when
     *                    that isn't known, which leaves what's kept as it is
     * @param notStuck    the times of moves they said they weren't stuck before, to add
     * @param takenBack   the times of any they take back
     * @return whether the solve is kept, and so its marks now are
     */
    @Transactional
    public boolean mark(Player player, Puzzle puzzle, SolveLog log, List<NotesSpan> notesPasses, List<Long> notStuck,
                        List<Long> takenBack) {
        if (!player.isSupporter(clock.instant())) {
            return false;
        }
        return jdbc.sql("""
                        UPDATE attempt_placements p SET
                            notes_passes = COALESCE(CAST(:notesPasses AS jsonb), p.notes_passes),
                            not_stuck = CASE WHEN :marked THEN (
                                SELECT COALESCE(jsonb_agg(t ORDER BY CAST(t AS bigint)), '[]')
                                FROM (SELECT jsonb_array_elements(COALESCE(p.not_stuck, '[]') || CAST(:notStuck AS jsonb)) AS t
                                      EXCEPT SELECT jsonb_array_elements(CAST(:takenBack AS jsonb))) said
                            ) ELSE p.not_stuck END
                        FROM attempts a
                        WHERE a.id = p.attempt_id AND a.player_id = :player AND a.puzzle_id = :puzzle
                          AND p.placements = CAST(:placements AS jsonb) AND p.hints = CAST(:hints AS jsonb)
                        """)
                .param("notesPasses", notesPasses == null ? null
                        : json.writeValueAsString(notesPasses.stream().map(s -> List.of(s.from(), s.to())).toList()), Types.VARCHAR)
                .param("marked", !notStuck.isEmpty() || !takenBack.isEmpty())
                .param("notStuck", json.writeValueAsString(notStuck))
                .param("takenBack", json.writeValueAsString(takenBack))
                .param("player", player.getId())
                .param("puzzle", puzzle.getId())
                .param("placements", json.writeValueAsString(log.placementTriples()))
                .param("hints", json.writeValueAsString(log.hints()))
                .update() > 0;
    }

    /** The player's kept log of the puzzle, if they have one (only supporters do). */
    @Transactional(readOnly = true)
    public Optional<SolveLog> latest(Player player, Puzzle puzzle) {
        return jdbc.sql("""
                        SELECT p.placements, p.hints, p.notes_passes, p.not_stuck
                        FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id
                        WHERE a.player_id = :player AND a.puzzle_id = :puzzle
                        ORDER BY a.completed_at DESC LIMIT 1
                        """)
                .param("player", player.getId())
                .param("puzzle", puzzle.getId())
                .query((rs, row) -> new String[]{rs.getString("placements"), rs.getString("hints"), rs.getString("notes_passes"),
                        rs.getString("not_stuck")})
                .optional()
                // Checked again as it's read: a log kept by an older engine or rules still has to fit.
                .flatMap(r -> SolveLog.parse(json.readValue(r[0], LISTS), json.readValue(r[1], TIMES), puzzle)
                        .map(kept -> kept.withMarks(marks(r[2], r[3]))));
    }

    /**
     * One of a player's kept solves with its puzzle, for reading many at once.
     *
     * @param givens    flat and row-major, 0 for empty
     * @param solution  the same
     * @param autoNotes they used Auto notes
     */
    public record KeptSolve(String shareCode, Difficulty difficulty, int size, int[] givens, int[] solution, Instant completedAt,
                            boolean autoNotes, SolveLog log) {
    }

    /**
     * The player's latest kept solves, newest first, that show how they solve a puzzle on their own
     * time: each puzzle's first solve only (they may remember the board the second time), and no
     * races (against someone, on a clock that doesn't stop when they step away). One query.
     */
    @Transactional(readOnly = true)
    public List<KeptSolve> recent(Player player, int limit) {
        return jdbc.sql("""
                        SELECT z.share_code, z.difficulty, z.size, z.givens, z.solution, a.completed_at, a.auto_notes_used,
                               p.placements, p.hints, p.notes_passes, p.not_stuck
                        FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id JOIN puzzles z ON z.id = a.puzzle_id
                        WHERE a.player_id = :player AND a.party_id IS NULL
                          AND NOT EXISTS (SELECT 1 FROM attempts e WHERE e.player_id = a.player_id AND e.puzzle_id = a.puzzle_id
                                                                     AND e.completed_at < a.completed_at)
                        ORDER BY a.completed_at DESC, a.id DESC LIMIT :limit
                        """)
                .param("player", player.getId())
                .param("limit", limit)
                .query((rs, row) -> {
                    int size = rs.getInt("size");
                    int[] givens = Grids.toCells(rs.getString("givens")), solution = Grids.toCells(rs.getString("solution"));
                    Optional<SolveLog> log = SolveLog.parse(json.readValue(rs.getString("placements"), LISTS),
                            json.readValue(rs.getString("hints"), TIMES), size, givens, solution);
                    if (log.isEmpty()) {
                        return Optional.<KeptSolve>empty();
                    }
                    return Optional.of(new KeptSolve(rs.getString("share_code"), Difficulty.valueOf(rs.getString("difficulty")),
                            size, givens, solution, SqlTimes.instant(rs, "completed_at"), rs.getBoolean("auto_notes_used"),
                            log.get().withMarks(marks(rs.getString("notes_passes"), rs.getString("not_stuck")))));
                })
                .list().stream().flatMap(Optional::stream).toList();
    }

    /** The marks as stored: {@code [[from, to], ...]} and {@code [t, ...]}, either null while it isn't known. */
    private Marks marks(String notesPasses, String notStuck) {
        return new Marks(
                notesPasses == null ? null : json.readValue(notesPasses, LISTS).stream()
                        .map(s -> new NotesSpan(s.get(0), s.get(1))).toList(),
                notStuck == null ? List.of() : json.readValue(notStuck, TIMES));
    }

    /** Deletes the player's logs, before their attempts go (account deletion). */
    public void deleteFor(long playerId) {
        jdbc.sql("DELETE FROM attempt_placements p USING attempts a WHERE a.id = p.attempt_id AND a.player_id = :id")
                .param("id", playerId).update();
    }

    /**
     * Deletes logs older than {@link #MAX_AGE}, and those older than {@link #LAPSED_AGE} of players
     * who are no longer supporters. Run by the nightly generator job.
     *
     * @return how many were deleted
     */
    @Transactional
    public int prune() {
        Instant now = clock.instant();
        int old = jdbc.sql("DELETE FROM attempt_placements WHERE created_at < :before")
                .param("before", SqlTimes.utc(now.minus(MAX_AGE))).update();
        int lapsed = jdbc.sql("""
                        DELETE FROM attempt_placements p USING attempts a, players pl
                        WHERE a.id = p.attempt_id AND pl.id = a.player_id AND p.created_at < :before
                          AND NOT %s
                        """.formatted(Player.isSupporterSql("pl")))
                .param("before", SqlTimes.utc(now.minus(LAPSED_AGE)))
                .param("now", SqlTimes.utc(now))
                .update();
        return old + lapsed;
    }
}
