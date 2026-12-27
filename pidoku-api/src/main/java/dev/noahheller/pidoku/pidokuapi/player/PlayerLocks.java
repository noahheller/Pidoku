package dev.noahheller.pidoku.pidokuapi.player;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Locks players' rows, for changes that two requests about the same player mustn't make at once.
 *
 * <p>Not a query in {@link PlayerRepository}: before a native query Hibernate writes the entities
 * changed so far, which would lock those rows first and break the order {@link #lock} keeps.
 */
@Component
public class PlayerLocks {

    private final JdbcClient jdbc;

    PlayerLocks(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Locks the players until the transaction ends. Always in id order, so two requests that lock
     * the same players can't each hold one and wait for the other.
     */
    public void lock(Long... playerIds) {
        jdbc.sql("SELECT id FROM players WHERE id IN (:ids) ORDER BY id FOR UPDATE")
                .param("ids", List.of(playerIds))
                .query(Long.class)
                .list();
    }
}
