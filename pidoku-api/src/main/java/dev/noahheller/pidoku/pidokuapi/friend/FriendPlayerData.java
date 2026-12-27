package dev.noahheller.pidoku.pidokuapi.friend;

import dev.noahheller.pidoku.pidokuapi.player.PlayerData;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Players' friendships and friend requests, in both directions, and the log of requests they sent. */
@Component
class FriendPlayerData implements PlayerData {

    private final JdbcClient jdbc;

    FriendPlayerData(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Leaves out a friendship or requests between the two, friendships {@code to} already has, and
     * requests to or from someone who is now their friend.
     */
    @Override
    public void merge(long from, long to) {
        // Both directions of each friendship, as FriendService keeps them.
        jdbc.sql("""
                        INSERT INTO friendships (player_id, friend_id, created_at)
                        SELECT :to, friend_id, created_at FROM friendships WHERE player_id = :from AND friend_id <> :to
                        UNION ALL
                        SELECT player_id, :to, created_at FROM friendships WHERE friend_id = :from AND player_id <> :to
                        ON CONFLICT (player_id, friend_id) DO NOTHING
                        """)
                .param("from", from).param("to", to).update();
        deleteFriendships(from);

        // Where both asked the same player, to's request is kept.
        jdbc.sql("""
                        INSERT INTO friend_requests (sender_id, recipient_id, created_at, declined_at)
                        SELECT :to, recipient_id, created_at, declined_at FROM friend_requests
                        WHERE sender_id = :from AND recipient_id <> :to
                        UNION ALL
                        SELECT sender_id, :to, created_at, declined_at FROM friend_requests
                        WHERE recipient_id = :from AND sender_id <> :to
                        ON CONFLICT (sender_id, recipient_id) DO NOTHING
                        """)
                .param("from", from).param("to", to).update();
        deleteRequests(from);
        jdbc.sql("""
                        DELETE FROM friend_requests r
                        WHERE (r.sender_id = :to OR r.recipient_id = :to)
                          AND EXISTS (SELECT 1 FROM friendships f
                                      WHERE f.player_id = r.sender_id AND f.friend_id = r.recipient_id)
                        """)
                .param("to", to).update();

        // Their sends of the last day still count toward the daily limit (V29).
        jdbc.sql("UPDATE friend_request_sends SET sender_id = :to WHERE sender_id = :from").param("from", from).param("to", to).update();
    }

    @Override
    public void delete(long playerId) {
        deleteFriendships(playerId);
        deleteRequests(playerId);
        jdbc.sql("DELETE FROM friend_request_sends WHERE sender_id = :id").param("id", playerId).update();
    }

    private void deleteFriendships(long playerId) {
        jdbc.sql("DELETE FROM friendships WHERE player_id = :id OR friend_id = :id").param("id", playerId).update();
    }

    private void deleteRequests(long playerId) {
        jdbc.sql("DELETE FROM friend_requests WHERE sender_id = :id OR recipient_id = :id").param("id", playerId).update();
    }
}
