package dev.noahheller.pidoku.pidokuapi.friend;

import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.streak.InvalidTodayException;
import dev.noahheller.pidoku.pidokuapi.streak.Streak;
import dev.noahheller.pidoku.pidokuapi.streak.StreakService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * Friendships between players. A friendship starts with a request the other player accepts (see
 * {@link FriendRequestService}); those made before requests existed (V23) were made by friend code
 * alone. Each friendship is two rows in {@code friendships}, one per direction (see V6), always
 * written and removed together here.
 */
@Service
public class FriendService {

    private final JdbcClient jdbc;
    private final StreakService streakService;

    public FriendService(JdbcClient jdbc, StreakService streakService) {
        this.jdbc = jdbc;
        this.streakService = streakService;
    }

    /**
     * The player's friends, by name (players without one last), then by when they were added.
     *
     * @param today the viewer's local date, to include each friend's current streak; null to leave
     *              streaks out
     * @throws InvalidTodayException if {@code today} isn't the date anywhere in the world right now
     */
    @Transactional(readOnly = true)
    public List<Friend> friendsOf(Player player, LocalDate today) {
        List<Friend> friends = jdbc.sql("""
                        SELECT p.id, p.display_name, NULL::integer AS current_streak
                        FROM friendships f
                        JOIN players p ON p.id = f.friend_id
                        WHERE f.player_id = :playerId
                        ORDER BY lower(p.display_name) NULLS LAST, f.created_at, p.id
                        """)
                .param("playerId", player.getId())
                .query(Friend.class)
                .list();
        if (today == null || friends.isEmpty()) {
            return friends;
        }
        Map<Long, Streak> streaks = streakService.forPlayers(friends.stream().map(Friend::id).toList(), today);
        return friends.stream().map(f -> f.withStreak(streaks.get(f.id()).current())).toList();
    }

    /**
     * Makes two players friends, both ways, and clears any requests between them. Making friends
     * who already are changes nothing. Callers check that both agreed: see FriendRequestService.
     */
    @Transactional
    public void befriend(long a, long b) {
        jdbc.sql("""
                        INSERT INTO friendships (player_id, friend_id)
                        VALUES (:a, :b), (:b, :a)
                        ON CONFLICT DO NOTHING
                        """)
                .param("a", a)
                .param("b", b)
                .update();
        jdbc.sql("""
                        DELETE FROM friend_requests
                        WHERE (sender_id = :a AND recipient_id = :b) OR (sender_id = :b AND recipient_id = :a)
                        """)
                .param("a", a)
                .param("b", b)
                .update();
    }

    /** Whether the two players are friends. */
    @Transactional(readOnly = true)
    public boolean areFriends(long a, long b) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM friendships WHERE player_id = :a AND friend_id = :b)")
                .param("a", a)
                .param("b", b)
                .query(Boolean.class)
                .single();
    }

    /** Ends a friendship, for both players. Removing someone who isn't a friend changes nothing. */
    @Transactional
    public void remove(Player player, long friendId) {
        jdbc.sql("""
                        DELETE FROM friendships
                        WHERE (player_id = :a AND friend_id = :b) OR (player_id = :b AND friend_id = :a)
                        """)
                .param("a", player.getId())
                .param("b", friendId)
                .update();
    }
}
