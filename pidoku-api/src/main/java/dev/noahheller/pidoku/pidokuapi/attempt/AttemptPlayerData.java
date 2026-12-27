package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Players' attempts, with the solve logs kept of them. Leaderboards and streaks are computed from
 * attempts, so moved solves rank under the other player from then on, and deleted ones leave every
 * leaderboard.
 */
@Component
class AttemptPlayerData implements PlayerData {

    private final JdbcClient jdbc;
    private final SolveLogService solveLogs;

    AttemptPlayerData(JdbcClient jdbc, SolveLogService solveLogs) {
        this.jdbc = jdbc;
        this.solveLogs = solveLogs;
    }

    /** Where both have an unfinished attempt at the same puzzle, {@code to}'s is kept. */
    @Override
    public void merge(long from, long to) {
        // At most one unfinished attempt per puzzle: attempts_open_key (V3).
        jdbc.sql("""
                        DELETE FROM attempts a
                        WHERE a.player_id = :from AND a.completed_at IS NULL
                          AND EXISTS (SELECT 1 FROM attempts b
                                      WHERE b.player_id = :to AND b.puzzle_id = a.puzzle_id AND b.completed_at IS NULL)
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE attempts SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
    }

    @Override
    public void delete(long playerId) {
        // Solve logs (V22) belong to their attempts, so they go first.
        solveLogs.deleteFor(playerId);
        jdbc.sql("DELETE FROM attempts WHERE player_id = :id").param("id", playerId).update();
    }
}
