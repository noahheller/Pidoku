package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleResponse;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The player's recent puzzles, from their attempts, so the list is the same on every device.
 */
@Service
public class RecentService {

    /** How many puzzles the list holds; older ones drop off. */
    public static final int LIMIT = 10;

    private final JdbcClient jdbc;
    private final PuzzleRepository puzzles;

    public RecentService(JdbcClient jdbc, PuzzleRepository puzzles) {
        this.jdbc = jdbc;
        this.puzzles = puzzles;
    }

    private record Row(long puzzleId, boolean completed, Long timeMs, int mistakes, long penaltyMs, long hintPenaltyMs,
                       int hintsUsed, boolean late, boolean autoNotesUsed, Instant lastPlayedAt) {

        /**
         * What the leaderboards add to the time. A solve has it stored; an unfinished game's mistakes
         * are only in its saved progress, so its penalty is worked out the same way here.
         */
        long penalty() {
            return completed ? penaltyMs : Penalties.mistakes(mistakes) + hintPenaltyMs;
        }
    }

    /**
     * The {@link #LIMIT} puzzles the player last played, unfinished ones first, then by when they
     * were last played. For each puzzle the attempt shown is the unfinished one if there is one
     * (a replay in progress), otherwise the latest solve. A party race's attempts only show once
     * the race is over.
     */
    @Transactional(readOnly = true)
    public List<RecentPuzzle> recent(Player player) {
        List<Row> rows = jdbc.sql("""
                        WITH played AS (
                            SELECT a.*, GREATEST(a.started_at, a.completed_at, a.progress_updated_at) AS last_played
                            FROM attempts a
                            WHERE a.player_id = :player AND %s
                        ),
                        latest AS (
                            SELECT DISTINCT ON (puzzle_id)
                                   puzzle_id, completed_at IS NOT NULL AS completed,
                                   CASE WHEN completed_at IS NOT NULL THEN %s
                                        ELSE (progress ->> 'activeMs')::bigint END AS time_ms,
                                   CASE WHEN completed_at IS NOT NULL THEN mistakes
                                        ELSE COALESCE((progress ->> 'mistakes')::int, 0) END AS mistakes,
                                   penalty_ms, hint_penalty_ms, hints_used, late, auto_notes_used,
                                   max(last_played) OVER (PARTITION BY puzzle_id) AS last_played
                            FROM played a
                            ORDER BY puzzle_id, completed_at IS NULL DESC, last_played DESC, id DESC
                        )
                        SELECT * FROM latest ORDER BY last_played DESC, puzzle_id DESC LIMIT :limit
                        """.formatted(AttemptSql.NOT_IN_RUNNING_RACE, AttemptSql.GAME_MS))
                .param("player", player.getId())
                .param("limit", LIMIT)
                .query((rs, n) -> new Row(rs.getLong("puzzle_id"), rs.getBoolean("completed"),
                        rs.getObject("time_ms", Long.class), rs.getInt("mistakes"), rs.getLong("penalty_ms"), rs.getLong("hint_penalty_ms"),
                        rs.getInt("hints_used"), rs.getBoolean("late"), rs.getBoolean("auto_notes_used"),
                        SqlTimes.instant(rs, "last_played")))
                .list();
        if (rows.isEmpty()) {
            return List.of();
        }

        List<Long> ids = rows.stream().map(Row::puzzleId).toList();
        Map<Long, Puzzle> byId = puzzles.findAllById(ids).stream().collect(Collectors.toMap(Puzzle::getId, Function.identity()));
        Map<Long, LocalDate> dailyDates = jdbc.sql("SELECT puzzle_id, puzzle_date FROM daily_puzzles WHERE puzzle_id IN (:ids)")
                .param("ids", ids)
                .query((rs, n) -> Map.entry(rs.getLong("puzzle_id"), rs.getObject("puzzle_date", LocalDate.class)))
                .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));

        return rows.stream()
                .sorted(Comparator.comparing(Row::completed)) // unfinished first; the sort is stable
                .map(row -> new RecentPuzzle(
                        PuzzleResponse.from(byId.get(row.puzzleId()), dailyDates.get(row.puzzleId())),
                        row.completed(), row.timeMs(), row.mistakes(), row.penalty(), row.autoNotesUsed(),
                        row.lastPlayedAt(), row.hintsUsed(), row.hintPenaltyMs(), row.late()))
                .toList();
    }
}
