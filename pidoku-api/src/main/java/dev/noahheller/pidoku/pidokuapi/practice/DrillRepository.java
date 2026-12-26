package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.common.Strategies;
import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Practice drills, players' attempts at them, and the lessons players have finished. The rules are
 * {@link PracticeService}'s: this only reads and writes, in its caller's transaction. The drills
 * themselves are cut by {@link DrillRefiller}.
 */
@Repository
class DrillRepository {

    private static final String ATTEMPT_SELECT = """
            SELECT a.id, a.strategy, a.wrong_tries, a.hints_used, a.finished_at IS NOT NULL AS finished,
                   d.board, d.notes, p.size, p.solution
            FROM drill_attempts a JOIN drills d ON d.id = a.drill_id JOIN puzzles p ON p.id = d.puzzle_id
            """;

    private final JdbcClient jdbc;

    DrillRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // --- Lessons ---------------------------------------------------------------------------------

    /** The lessons the player has finished: techniques' names, and combos' ({@link ComboLessons#completionKey}). */
    Set<String> finishedLessons(long playerId) {
        return new HashSet<>(jdbc.sql("SELECT strategy FROM lesson_completions WHERE player_id = :player")
                .param("player", playerId)
                .query(String.class)
                .list());
    }

    boolean hasFinishedLesson(long playerId, String lesson) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM lesson_completions WHERE player_id = :player AND strategy = :lesson)")
                .param("player", playerId)
                .param("lesson", lesson)
                .query(Boolean.class)
                .single();
    }

    /** Doing it again changes nothing. */
    void finishLesson(long playerId, String lesson, Instant now) {
        jdbc.sql("""
                        INSERT INTO lesson_completions (player_id, strategy, completed_at) VALUES (:player, :lesson, :now)
                        ON CONFLICT DO NOTHING
                        """)
                .param("player", playerId)
                .param("lesson", lesson)
                .param("now", SqlTimes.utc(now))
                .update();
    }

    // --- Drills ----------------------------------------------------------------------------------

    /** A drill to hand out. */
    record DrillRow(long id, DrillBoard board) {
    }

    /** The techniques there are drills of. */
    Set<String> techniquesWithDrills() {
        return new HashSet<>(jdbc.sql("SELECT DISTINCT strategy FROM drills WHERE retired_at IS NULL")
                .query(String.class)
                .list());
    }

    /** Drills of the technique the player hasn't seen, at random, those cut by the current engine first. */
    List<DrillRow> unseen(long playerId, StrategyEnum strategy, int limit) {
        return jdbc.sql("""
                        SELECT d.id, p.size, d.board, d.notes FROM drills d JOIN puzzles p ON p.id = d.puzzle_id
                        WHERE d.strategy = :strategy AND d.retired_at IS NULL
                          AND NOT EXISTS (SELECT 1 FROM drill_attempts a WHERE a.player_id = :player AND a.drill_id = d.id)
                        ORDER BY d.engine_version = :version DESC, random() LIMIT :limit
                        """)
                .param("strategy", strategy.name())
                .param("version", PidokuEngine.VERSION)
                .param("player", playerId)
                .param("limit", limit)
                .query(DrillRepository::toDrill)
                .list();
    }

    /** Drills of the technique the player has seen, the one they saw longest ago first. */
    List<DrillRow> seenLongestAgo(long playerId, StrategyEnum strategy, int limit) {
        return jdbc.sql("""
                        SELECT d.id, p.size, d.board, d.notes
                        FROM drills d JOIN puzzles p ON p.id = d.puzzle_id
                        JOIN (SELECT drill_id, max(started_at) AS last FROM drill_attempts
                              WHERE player_id = :player AND strategy = :strategy GROUP BY drill_id) seen
                          ON seen.drill_id = d.id
                        WHERE d.retired_at IS NULL
                        ORDER BY seen.last LIMIT :limit
                        """)
                .param("strategy", strategy.name())
                .param("player", playerId)
                .param("limit", limit)
                .query(DrillRepository::toDrill)
                .list();
    }

    private static DrillRow toDrill(ResultSet rs, int row) throws SQLException {
        return new DrillRow(rs.getLong("id"), toBoard(rs));
    }

    private static DrillBoard toBoard(ResultSet rs) throws SQLException {
        return new DrillBoard(rs.getInt("size"), rs.getString("board"), rs.getString("notes"));
    }

    // --- Attempts --------------------------------------------------------------------------------

    /**
     * A player's attempt at a drill, with its board.
     *
     * @param strategy null if the stored technique is one the engine no longer has
     * @param solution its puzzle's, as {@link DrillBoard#digits} are encoded
     */
    record DrillAttemptRow(long id, StrategyEnum strategy, DrillBoard board, String solution, int wrongTries,
                           int hintsUsed, boolean finished) {
    }

    /**
     * How a player has done at a technique's drills.
     *
     * @param tried    those they finished, solved or given up on
     * @param solved   of those, the ones they got
     * @param firstTry of those, the ones they got without a wrong answer or a hint
     */
    record ProgressRow(String strategy, int tried, int solved, int firstTry) {
    }

    /** Of the techniques the player has started a drill of. */
    List<ProgressRow> progress(long playerId) {
        return jdbc.sql("""
                        SELECT strategy,
                               count(*) FILTER (WHERE finished_at IS NOT NULL) AS tried,
                               count(*) FILTER (WHERE outcome = 'CORRECT') AS solved,
                               count(*) FILTER (WHERE outcome = 'CORRECT' AND wrong_tries = 0 AND hints_used = 0) AS first_try
                        FROM drill_attempts WHERE player_id = :player GROUP BY strategy
                        """)
                .param("player", playerId)
                .query((rs, n) -> new ProgressRow(rs.getString("strategy"), rs.getInt("tried"), rs.getInt("solved"),
                        rs.getInt("first_try")))
                .list();
    }

    /** When the player started each drill they started after {@code since}, oldest first. */
    List<Instant> startedAfter(long playerId, Instant since) {
        return jdbc.sql("""
                        SELECT started_at FROM drill_attempts
                        WHERE player_id = :player AND started_at > :since ORDER BY started_at
                        """)
                .param("player", playerId)
                .param("since", SqlTimes.utc(since))
                .query(SqlTimes::onlyInstant)
                .list();
    }

    /** The player's unfinished drill of the technique: they have one at most (drill_attempts_open_key, V15). */
    Optional<DrillAttemptRow> findOpen(long playerId, StrategyEnum strategy) {
        return jdbc.sql(ATTEMPT_SELECT + " WHERE a.player_id = :player AND a.strategy = :strategy AND a.finished_at IS NULL")
                .param("player", playerId)
                .param("strategy", strategy.name())
                .query(DrillRepository::toAttempt)
                .optional();
    }

    /** The attempt if it's the player's, finished or not, row-locked until the transaction ends. */
    Optional<DrillAttemptRow> lockAttempt(long playerId, long attemptId) {
        return jdbc.sql(ATTEMPT_SELECT + " WHERE a.id = :id AND a.player_id = :player FOR UPDATE OF a")
                .param("id", attemptId)
                .param("player", playerId)
                .query(DrillRepository::toAttempt)
                .optional();
    }

    /** @return the new attempt's id */
    long insertAttempt(long playerId, long drillId, StrategyEnum strategy, Instant now) {
        return jdbc.sql("""
                        INSERT INTO drill_attempts (player_id, drill_id, strategy, started_at)
                        VALUES (:player, :drill, :strategy, :now) RETURNING id
                        """)
                .param("player", playerId)
                .param("drill", drillId)
                .param("strategy", strategy.name())
                .param("now", SqlTimes.utc(now))
                .query(Long.class)
                .single();
    }

    void deleteAttempt(long attemptId) {
        jdbc.sql("DELETE FROM drill_attempts WHERE id = :id").param("id", attemptId).update();
    }

    void addWrongTry(long attemptId) {
        jdbc.sql("UPDATE drill_attempts SET wrong_tries = wrong_tries + 1 WHERE id = :id").param("id", attemptId).update();
    }

    void setHintsUsed(long attemptId, int hintsUsed) {
        jdbc.sql("UPDATE drill_attempts SET hints_used = :used WHERE id = :id")
                .param("used", hintsUsed)
                .param("id", attemptId)
                .update();
    }

    /** How a drill ends. Stored by name (V15). */
    enum Outcome {
        CORRECT,
        /** They gave up, and were shown the move. */
        REVEALED
    }

    void finishAttempt(long attemptId, Outcome outcome, Instant now) {
        jdbc.sql("UPDATE drill_attempts SET finished_at = :now, outcome = :outcome WHERE id = :id")
                .param("now", SqlTimes.utc(now))
                .param("outcome", outcome.name())
                .param("id", attemptId)
                .update();
    }

    private static DrillAttemptRow toAttempt(ResultSet rs, int row) throws SQLException {
        return new DrillAttemptRow(rs.getLong("id"), Strategies.find(rs.getString("strategy")).orElse(null), toBoard(rs),
                rs.getString("solution"), rs.getInt("wrong_tries"), rs.getInt("hints_used"), rs.getBoolean("finished"));
    }
}
