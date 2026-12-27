package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Players' practice drills and finished lessons. */
@Component
class PracticePlayerData implements PlayerData {

    private final JdbcClient jdbc;

    PracticePlayerData(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Where both have an unfinished drill of the same technique, {@code to}'s is kept. A lesson
     * either of them finished stays finished.
     */
    @Override
    public void merge(long from, long to) {
        // At most one unfinished drill per technique: drill_attempts_open_key (V15).
        jdbc.sql("""
                        DELETE FROM drill_attempts a
                        WHERE a.player_id = :from AND a.finished_at IS NULL
                          AND EXISTS (SELECT 1 FROM drill_attempts b
                                      WHERE b.player_id = :to AND b.strategy = a.strategy AND b.finished_at IS NULL)
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE drill_attempts SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("""
                        INSERT INTO lesson_completions (player_id, strategy, completed_at)
                        SELECT :to, strategy, completed_at FROM lesson_completions WHERE player_id = :from
                        ON CONFLICT (player_id, strategy)
                            DO UPDATE SET completed_at = LEAST(lesson_completions.completed_at, EXCLUDED.completed_at)
                        """)
                .param("from", from).param("to", to).update();
        deleteLessons(from);
    }

    @Override
    public void delete(long playerId) {
        jdbc.sql("DELETE FROM drill_attempts WHERE player_id = :id").param("id", playerId).update();
        deleteLessons(playerId);
    }

    private void deleteLessons(long playerId) {
        jdbc.sql("DELETE FROM lesson_completions WHERE player_id = :id").param("id", playerId).update();
    }
}
