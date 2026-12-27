package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.attempt.AttemptSql;
import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.daily.DailyPuzzleService;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.streak.InvalidTodayException;
import dev.noahheller.pidoku.pidokuapi.streak.Streak;
import dev.noahheller.pidoku.pidokuapi.streak.StreakService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;

/**
 * The player's finished puzzles for the stats page and the Lab ({@link PlayerSolves}), read from
 * their attempts per request. Which solve of a puzzle counts is decided here, the same way as on
 * the leaderboards; everything else is worked out in the browser.
 *
 * <p>A race's solves are left out until it's over, since their share codes are kept back until then.
 */
@Service
public class SolvesService {

    /** More than anyone has: it only bounds the answer's size. */
    static final int MAX_SOLVES = 5_000;

    private final JdbcClient jdbc;
    private final StreakService streakService;
    private final Clock clock;

    public SolvesService(JdbcClient jdbc, StreakService streakService, Clock clock) {
        this.jdbc = jdbc;
        this.streakService = streakService;
        this.clock = clock;
    }

    /**
     * @param today the player's local date, for the streak
     * @throws InvalidTodayException if {@code today} isn't the date anywhere in the world right now
     */
    @Transactional(readOnly = true)
    public PlayerSolves forPlayer(Player player, LocalDate today) {
        Streak streak = streakService.forPlayer(player.getId(), today);
        // One more than is sent, to tell whether there are more.
        List<PlayerSolves.Solve> newestFirst = jdbc.sql("""
                        SELECT * FROM (
                            SELECT p.share_code, p.difficulty, d.puzzle_date IS NOT NULL AS daily,
                                   d.puzzle_date IS NULL AND p.source = 'POOL' AS random,
                                   a.party_id IS NOT NULL AS race, a.completed_at, %s AS game_ms,
                                   a.penalty_ms - a.hint_penalty_ms AS mistake_penalty_ms, a.hint_penalty_ms,
                                   a.mistakes, a.hints_used, a.auto_notes_used, p.size * p.size - p.clue_count AS digits,
                                   row_number() OVER (PARTITION BY a.puzzle_id ORDER BY a.completed_at, a.id) = 1
                                       -- A daily counts from when its date began in the earliest time zone (UTC+14).
                                       AND (d.puzzle_date IS NULL OR a.started_at >= %s) AS counts,
                                   %s AS shown, a.id
                            FROM attempts a
                            JOIN puzzles p ON p.id = a.puzzle_id
                            LEFT JOIN daily_puzzles d ON d.puzzle_id = a.puzzle_id
                            WHERE a.player_id = :playerId AND a.completed_at IS NOT NULL
                        ) s
                        WHERE shown
                        ORDER BY completed_at DESC, id DESC
                        LIMIT :limit
                        """.formatted(AttemptSql.GAME_MS, DailyPuzzleService.opensAtSql("d.puzzle_date"), AttemptSql.NOT_IN_RUNNING_RACE))
                .param("playerId", player.getId())
                .param("limit", MAX_SOLVES + 1)
                .query((rs, n) -> new PlayerSolves.Solve(rs.getString("share_code"), Difficulty.valueOf(rs.getString("difficulty")),
                        rs.getBoolean("daily"), rs.getBoolean("random"), rs.getBoolean("race"),
                        SqlTimes.instant(rs, "completed_at"), rs.getLong("game_ms"), rs.getLong("mistake_penalty_ms"),
                        rs.getLong("hint_penalty_ms"), rs.getInt("mistakes"), rs.getInt("hints_used"),
                        rs.getBoolean("auto_notes_used"), rs.getInt("digits"), rs.getBoolean("counts")))
                .list();
        boolean truncated = newestFirst.size() > MAX_SOLVES;
        List<PlayerSolves.Solve> solves = (truncated ? newestFirst.subList(0, MAX_SOLVES) : newestFirst).reversed();

        long unfinishedMs = jdbc.sql("""
                        SELECT COALESCE(sum(CAST(progress ->> 'activeMs' AS bigint)), 0) FROM attempts
                        WHERE player_id = :playerId AND completed_at IS NULL
                        """)
                .param("playerId", player.getId())
                .query(Long.class).single();
        return new PlayerSolves(player.isSupporter(clock.instant()), streak.current(), streak.best(), unfinishedMs, truncated,
                List.copyOf(solves));
    }
}
