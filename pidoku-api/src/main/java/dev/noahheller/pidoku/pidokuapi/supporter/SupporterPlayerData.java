package dev.noahheller.pidoku.pidokuapi.supporter;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Players' supporter codes and Ko-fi payment records. The badge itself is on the player. */
@Component
class SupporterPlayerData implements PlayerData {

    private final JdbcClient jdbc;

    SupporterPlayerData(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** An unused code moves only if {@code to} has none. */
    @Override
    public void merge(long from, long to) {
        jdbc.sql("UPDATE kofi_payments SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("""
                        UPDATE supporter_codes SET player_id = :to
                        WHERE player_id = :from AND NOT EXISTS (SELECT 1 FROM supporter_codes WHERE player_id = :to)
                        """)
                .param("from", from).param("to", to).update();
        deleteCode(from);
    }

    @Override
    public void delete(long playerId) {
        jdbc.sql("DELETE FROM kofi_payments WHERE player_id = :id").param("id", playerId).update();
        deleteCode(playerId);
    }

    private void deleteCode(long playerId) {
        jdbc.sql("DELETE FROM supporter_codes WHERE player_id = :id").param("id", playerId).update();
    }
}
