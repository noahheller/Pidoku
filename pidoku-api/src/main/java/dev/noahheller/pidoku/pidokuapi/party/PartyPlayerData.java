package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The parties players host and are in, and their co-op moves (V24, V25).
 *
 * <p>Before the attempts: where both players raced in one party, the attempts of the one being
 * merged have to leave it before they move, since a player has one attempt per puzzle in a party
 * (attempts_party_puzzle_key, V28).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class PartyPlayerData implements PlayerData {

    private final JdbcClient jdbc;

    PartyPlayerData(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Where both are in the same party, {@code to} stays in it and their race is the one that stands;
     * both players' co-op moves count. {@code from}'s open lobby closes if {@code to} has one too.
     */
    @Override
    public void merge(long from, long to) {
        leaveSharedParties(from, to);
        // At most one open lobby per host: parties_open_lobby_key.
        jdbc.sql("""
                        UPDATE parties SET status = 'CANCELLED'
                        WHERE host_id = :from AND status = 'LOBBY'
                          AND EXISTS (SELECT 1 FROM parties WHERE host_id = :to AND status = 'LOBBY')
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE parties SET host_id = :to WHERE host_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("UPDATE party_members SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("UPDATE coop_moves SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
    }

    /**
     * Takes {@code from} out of the parties both are in. Their unfinished attempts there are deleted,
     * their clock being the party's; solves stay on the puzzle's leaderboard and in history.
     */
    private void leaveSharedParties(long from, long to) {
        String inSharedParty = """
                a.player_id = :from AND a.party_id IS NOT NULL
                AND EXISTS (SELECT 1 FROM party_members t WHERE t.party_id = a.party_id AND t.player_id = :to)""";
        jdbc.sql("DELETE FROM attempts a WHERE a.completed_at IS NULL AND " + inSharedParty)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE attempts a SET party_id = NULL WHERE " + inSharedParty)
                .param("from", from).param("to", to).update();
        jdbc.sql("""
                        DELETE FROM party_members m
                        WHERE m.player_id = :from
                          AND EXISTS (SELECT 1 FROM party_members t WHERE t.party_id = m.party_id AND t.player_id = :to)
                        """)
                .param("from", from).param("to", to).update();
    }

    /**
     * They leave every party (their co-op digits stay on its boards, uncredited), and ones they host
     * lose their host, closing if not started yet.
     */
    @Override
    public void delete(long playerId) {
        jdbc.sql("DELETE FROM coop_moves WHERE player_id = :id").param("id", playerId).update();
        jdbc.sql("DELETE FROM party_members WHERE player_id = :id").param("id", playerId).update();
        jdbc.sql("""
                        UPDATE parties SET host_id = NULL,
                            status = CASE WHEN status = 'LOBBY' THEN 'CANCELLED' ELSE status END
                        WHERE host_id = :id
                        """)
                .param("id", playerId).update();
    }
}
