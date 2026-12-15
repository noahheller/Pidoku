package dev.noahheller.pidoku.pidokuapi.solvelog;

import dev.noahheller.pidoku.pidokuapi.attempt.Attempt;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Supporters' solves, digit by digit (table {@code attempt_placements}, V22), so "Your solve" works
 * on any device. Everyone's browser keeps its own full log; the server keeps this copy only for
 * supporters, at most one per player and puzzle (the latest solve), for at most a year.
 */
@Slf4j
@Service
public class SolveLogService {

    /** Kept this long at most. */
    static final Duration MAX_AGE = Duration.ofDays(365);
    /** Once the player is no longer a supporter, kept this long after the solve. */
    static final Duration LAPSED_AGE = Duration.ofDays(90);

    private static final TypeReference<List<List<Long>>> TRIPLES = new TypeReference<>() {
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
     * Keeps a just-completed attempt's log, if the player is a supporter and the log is one the
     * puzzle could have; otherwise does nothing. It replaces the player's log of an earlier solve of
     * the same puzzle, and is skipped if they already have one of a later solve (a completion
     * resent from the offline queue after a replay). Never throws for a bad log: the solve it came
     * with is recorded regardless.
     *
     * @return whether it was kept
     */
    @Transactional
    public boolean keep(Player player, Attempt attempt, List<List<Long>> placements, List<Long> hints) {
        if (placements == null || !attempt.isCompleted() || !player.isSupporter(clock.instant())) return false;
        Optional<SolveLog> parsed = SolveLog.parse(placements, hints, attempt.getPuzzle());
        if (parsed.isEmpty()) {
            log.debug("Dropped an invalid solve log for attempt {}", attempt.getId());
            return false;
        }
        boolean laterKept = jdbc.sql("""
                        SELECT EXISTS (SELECT 1 FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id
                                       WHERE a.player_id = :player AND a.puzzle_id = :puzzle AND a.completed_at > :completedAt)
                        """)
                .param("player", player.getId())
                .param("puzzle", attempt.getPuzzle().getId())
                .param("completedAt", Timestamp.from(attempt.getCompletedAt()))
                .query(Boolean.class).single();
        if (laterKept) return false;

        jdbc.sql("""
                        INSERT INTO attempt_placements (attempt_id, placements, hints, created_at)
                        VALUES (:attempt, CAST(:placements AS jsonb), CAST(:hints AS jsonb), :at)
                        ON CONFLICT (attempt_id) DO UPDATE SET placements = EXCLUDED.placements, hints = EXCLUDED.hints
                        """)
                .param("attempt", attempt.getId())
                .param("placements", json.writeValueAsString(parsed.get().placementTriples()))
                .param("hints", json.writeValueAsString(parsed.get().hints()))
                .param("at", Timestamp.from(clock.instant()))
                .update();
        jdbc.sql("""
                        DELETE FROM attempt_placements p USING attempts a
                        WHERE a.id = p.attempt_id AND a.player_id = :player AND a.puzzle_id = :puzzle AND a.id <> :attempt
                        """)
                .param("player", player.getId())
                .param("puzzle", attempt.getPuzzle().getId())
                .param("attempt", attempt.getId())
                .update();
        return true;
    }

    /** The player's kept log of the puzzle, if they have one (only supporters do). */
    @Transactional(readOnly = true)
    public Optional<SolveLog> latest(Player player, Puzzle puzzle) {
        return jdbc.sql("""
                        SELECT p.placements, p.hints FROM attempt_placements p JOIN attempts a ON a.id = p.attempt_id
                        WHERE a.player_id = :player AND a.puzzle_id = :puzzle
                        ORDER BY a.completed_at DESC LIMIT 1
                        """)
                .param("player", player.getId())
                .param("puzzle", puzzle.getId())
                .query((rs, row) -> new String[]{rs.getString("placements"), rs.getString("hints")})
                .optional()
                // Checked again as it's read: a log kept by an older engine or rules still has to fit.
                .flatMap(r -> SolveLog.parse(json.readValue(r[0], TRIPLES), json.readValue(r[1], TIMES), puzzle));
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
                .param("before", Timestamp.from(now.minus(MAX_AGE))).update();
        int lapsed = jdbc.sql("""
                        DELETE FROM attempt_placements p USING attempts a, players pl
                        WHERE a.id = p.attempt_id AND pl.id = a.player_id AND p.created_at < :before
                          AND (pl.supporter_since IS NULL OR (pl.supporter_until IS NOT NULL AND pl.supporter_until < :now))
                        """)
                .param("before", Timestamp.from(now.minus(LAPSED_AGE)))
                .param("now", Timestamp.from(now))
                .update();
        return old + lapsed;
    }
}
