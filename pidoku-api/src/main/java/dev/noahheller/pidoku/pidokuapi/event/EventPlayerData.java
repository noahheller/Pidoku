package dev.noahheller.pidoku.pidokuapi.event;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Players' analytics events. */
@Component
class EventPlayerData implements PlayerData {

    private final JdbcClient jdbc;

    EventPlayerData(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void merge(long from, long to) {
        jdbc.sql("UPDATE events SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
    }

    @Override
    public void delete(long playerId) {
        jdbc.sql("DELETE FROM events WHERE player_id = :id").param("id", playerId).update();
    }
}
