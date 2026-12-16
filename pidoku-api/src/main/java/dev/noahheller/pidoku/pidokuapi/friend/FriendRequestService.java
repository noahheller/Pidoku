package dev.noahheller.pidoku.pidokuapi.friend;

import com.fasterxml.jackson.annotation.JsonValue;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.GoogleRequiredException;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.PlayerNotFoundException;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.RequestNotFoundException;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.RequestToSelfException;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.TooManyRequestsException;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.ShareCodeGenerator;
import dev.noahheller.pidoku.pidokuapi.web.ApiIds;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;

/**
 * Friend requests (V23): every friendship starts with one player asking and the other accepting.
 * Sending and accepting need a Google sign-in, so a friendship is with someone who won't vanish
 * with a cleared browser; anonymous players can still see requests sent to them, and accept once
 * they've signed in.
 *
 * <p>A declined request isn't shown to its sender as declined: it stays "requested" on their side,
 * and asking again does nothing until {@link #DECLINE_COOLDOWN} has passed. Requests from
 * shadow-banned players (V20) are kept but never shown, so the sender can't tell.
 */
@Service
public class FriendRequestService {

    /** How many requests a player may send in 24 hours. */
    public static final int DAILY_SENDS = 20;
    /** How long a declined request keeps its sender from asking again. */
    public static final Duration DECLINE_COOLDOWN = Duration.ofDays(7);
    /** How many people "people you may know" lists. */
    public static final int SUGGESTIONS = 10;

    /** How many friends two players have in common, as a column for the player {@code p.id}. */
    private static final String MUTUAL_FRIENDS = """
            (SELECT count(*) FROM friendships mine
             JOIN friendships theirs ON theirs.player_id = mine.friend_id
             WHERE mine.player_id = :me AND theirs.friend_id = p.id)""";

    private final JdbcClient jdbc;
    private final PlayerRepository players;
    private final FriendService friendService;
    private final Clock clock;

    public FriendRequestService(JdbcClient jdbc, PlayerRepository players, FriendService friendService, Clock clock) {
        this.jdbc = jdbc;
        this.players = players;
        this.friendService = friendService;
        this.clock = clock;
    }

    /** What sending a request did. */
    public enum Status {
        /** The request is waiting for the other player (also when it already was). */
        SENT,
        /** The two are friends: they already were, or the other player had asked first. */
        FRIENDS;

        @JsonValue
        public String id() {
            return ApiIds.of(this);
        }
    }

    /**
     * @param status what happened
     * @param friend the other player, as they'd appear in the friend list
     */
    public record SentRequest(Status status, Friend friend) {
    }

    /**
     * A request, to or from the player.
     *
     * @param playerId      the other player
     * @param displayName   null if they haven't picked one
     * @param mutualFriends how many friends the two have in common
     * @param sentAt        when it was sent
     */
    public record Request(long playerId, String displayName, int mutualFriends, Instant sentAt) {
    }

    /**
     * @param incoming requests waiting for the player to answer, newest first
     * @param outgoing requests the player sent that haven't been accepted, newest first
     */
    public record FriendRequests(List<Request> incoming, List<Request> outgoing) {
    }

    /**
     * Someone the player may know: a friend of their friends.
     *
     * @param mutualFriends how many of the player's friends are their friends too
     * @param mutualNames   up to two of those friends' names, for "Friends with Ada and Bob"
     */
    public record Suggestion(long playerId, String displayName, int mutualFriends, List<String> mutualNames) {
    }

    /**
     * Asks the player with this friend code to be friends.
     *
     * @param friendCode as typed: surrounding spaces and case don't matter
     * @throws FriendCodeNotFoundException if no player has the code
     * @throws OwnFriendCodeException      if it's the player's own code
     * @see #send(Player, long)
     */
    @Transactional
    public SentRequest sendByCode(Player player, String friendCode) {
        requireGoogle(player);
        String code = ShareCodeGenerator.normalize(friendCode == null ? "" : friendCode);
        Player recipient = players.findByFriendCode(code).orElseThrow(() -> new FriendCodeNotFoundException(code));
        if (recipient.getId().equals(player.getId())) {
            throw new OwnFriendCodeException();
        }
        return send(player, recipient);
    }

    /**
     * Asks another player to be friends. If they had already asked the player, the two become
     * friends at once. Asking someone already asked, or already a friend, changes nothing.
     *
     * @throws GoogleRequiredException   if the player hasn't signed in with Google
     * @throws PlayerNotFoundException   if there's no such player
     * @throws RequestToSelfException    if it's the player themselves
     * @throws TooManyRequestsException  past {@link #DAILY_SENDS} requests in 24 hours
     */
    @Transactional
    public SentRequest send(Player player, long recipientId) {
        requireGoogle(player);
        if (recipientId == player.getId()) {
            throw new RequestToSelfException();
        }
        Player recipient = players.findById(recipientId).orElseThrow(() -> new PlayerNotFoundException(recipientId));
        return send(player, recipient);
    }

    private SentRequest send(Player player, Player recipient) {
        long me = player.getId();
        long them = recipient.getId();
        Friend friend = new Friend(them, recipient.getDisplayName(), null);
        lock(me, them);
        if (friendService.areFriends(me, them)) {
            return new SentRequest(Status.FRIENDS, friend);
        }
        // They asked first (even if the player once declined it): both want it.
        if (exists(them, me)) {
            friendService.befriend(me, them);
            return new SentRequest(Status.FRIENDS, friend);
        }
        Instant now = clock.instant();
        // Waiting already, or declined too recently to ask again (which the sender isn't told).
        if (exists(me, them) && !declinedBefore(me, them, now.minus(DECLINE_COOLDOWN))) {
            return new SentRequest(Status.SENT, friend);
        }
        // Counted from the send log (V29), not the requests: cancelling one deletes it, and mustn't
        // give the send back. The player is locked above, so two sends can't both slip under.
        OffsetDateTime since = at(now.minus(Duration.ofDays(1)));
        jdbc.sql("DELETE FROM friend_request_sends WHERE sender_id = :me AND sent_at <= :since")
                .param("me", me)
                .param("since", since)
                .update();
        int sentToday = jdbc.sql("SELECT count(*) FROM friend_request_sends WHERE sender_id = :me")
                .param("me", me)
                .query(Integer.class)
                .single();
        if (sentToday >= DAILY_SENDS) {
            throw new TooManyRequestsException();
        }
        jdbc.sql("INSERT INTO friend_request_sends (sender_id, sent_at) VALUES (:me, :now)")
                .param("me", me)
                .param("now", at(now))
                .update();
        jdbc.sql("""
                        INSERT INTO friend_requests (sender_id, recipient_id, created_at)
                        VALUES (:me, :them, :now)
                        ON CONFLICT (sender_id, recipient_id) DO UPDATE SET created_at = :now, declined_at = NULL
                        """)
                .param("me", me)
                .param("them", them)
                .param("now", at(now))
                .update();
        return new SentRequest(Status.SENT, friend);
    }

    /**
     * Accepts a request: the two become friends. Also works on a request the player declined
     * earlier, if they've changed their mind.
     *
     * @return the new friend
     * @throws GoogleRequiredException  if the player hasn't signed in with Google
     * @throws RequestNotFoundException if that player hasn't asked
     */
    @Transactional
    public Friend accept(Player player, long senderId) {
        requireGoogle(player);
        lock(player.getId(), senderId);
        if (!exists(senderId, player.getId())) {
            throw new RequestNotFoundException(senderId);
        }
        friendService.befriend(player.getId(), senderId);
        Player sender = players.findById(senderId).orElseThrow();
        return new Friend(senderId, sender.getDisplayName(), null);
    }

    /**
     * Declines the other player's request to the player, and cancels the player's request to
     * them. Doesn't end a friendship. Removing a request that isn't there changes nothing.
     */
    @Transactional
    public void remove(Player player, long otherId) {
        jdbc.sql("""
                        UPDATE friend_requests SET declined_at = :now
                        WHERE sender_id = :them AND recipient_id = :me AND declined_at IS NULL
                        """)
                .param("me", player.getId())
                .param("them", otherId)
                .param("now", at(clock.instant()))
                .update();
        jdbc.sql("DELETE FROM friend_requests WHERE sender_id = :me AND recipient_id = :them")
                .param("me", player.getId())
                .param("them", otherId)
                .update();
    }

    /** The requests waiting for the player, and the ones they're waiting on. */
    @Transactional(readOnly = true)
    public FriendRequests requests(Player player) {
        List<Request> incoming = jdbc.sql("""
                        SELECT p.id, p.display_name, %s AS mutual_friends, r.created_at
                        FROM friend_requests r
                        JOIN players p ON p.id = r.sender_id
                        WHERE r.recipient_id = :me AND r.declined_at IS NULL AND p.banned_at IS NULL
                          AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.player_id = :me AND f.friend_id = p.id)
                        ORDER BY r.created_at DESC, p.id
                        """.formatted(MUTUAL_FRIENDS))
                .param("me", player.getId())
                .query(FriendRequestService::request)
                .list();
        // Declined ones too: the sender isn't told.
        List<Request> outgoing = jdbc.sql("""
                        SELECT p.id, p.display_name, %s AS mutual_friends, r.created_at
                        FROM friend_requests r
                        JOIN players p ON p.id = r.recipient_id
                        WHERE r.sender_id = :me
                          AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.player_id = :me AND f.friend_id = p.id)
                        ORDER BY r.created_at DESC, p.id
                        """.formatted(MUTUAL_FRIENDS))
                .param("me", player.getId())
                .query(FriendRequestService::request)
                .list();
        return new FriendRequests(incoming, outgoing);
    }

    /**
     * People the player may know: friends of their friends, most friends in common first. Only
     * players signed in with Google (others can't accept), who aren't shadow-banned and whose
     * profile isn't private, since those opted out of being found. Leaves out the player's friends
     * and anyone with a request either way between them, declined ones included, so declining or
     * being declined also dismisses.
     */
    @Transactional(readOnly = true)
    public List<Suggestion> suggestions(Player player) {
        return jdbc.sql("""
                        SELECT p.id, p.display_name, count(*) AS mutual_friends,
                               array_agg(m.display_name ORDER BY lower(m.display_name))
                                   FILTER (WHERE m.display_name IS NOT NULL) AS mutual_names
                        FROM friendships mine
                        JOIN friendships theirs ON theirs.player_id = mine.friend_id
                        JOIN players m ON m.id = mine.friend_id
                        JOIN players p ON p.id = theirs.friend_id
                        WHERE mine.player_id = :me AND theirs.friend_id <> :me
                          AND p.google_at IS NOT NULL AND p.banned_at IS NULL AND p.profile_visibility <> 'private'
                          AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.player_id = :me AND f.friend_id = p.id)
                          AND NOT EXISTS (SELECT 1 FROM friend_requests r
                                          WHERE (r.sender_id = :me AND r.recipient_id = p.id)
                                             OR (r.sender_id = p.id AND r.recipient_id = :me))
                        GROUP BY p.id, p.display_name
                        ORDER BY mutual_friends DESC, lower(p.display_name) NULLS LAST, p.id
                        LIMIT :limit
                        """)
                .param("me", player.getId())
                .param("limit", SUGGESTIONS)
                .query((rs, i) -> new Suggestion(rs.getLong("id"), rs.getString("display_name"),
                        rs.getInt("mutual_friends"), names(rs.getArray("mutual_names"))))
                .list();
    }

    private static void requireGoogle(Player player) {
        if (!player.isGoogle()) {
            throw new GoogleRequiredException();
        }
    }

    /** Locks both players, in id order, so two requests between them can't cross unseen. */
    private void lock(long a, long b) {
        jdbc.sql("SELECT id FROM players WHERE id IN (:a, :b) ORDER BY id FOR UPDATE")
                .param("a", a).param("b", b).query(Long.class).list();
    }

    /** Whether {@code sender} has a request to {@code recipient}, pending or declined. */
    private boolean exists(long sender, long recipient) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM friend_requests WHERE sender_id = :s AND recipient_id = :r)")
                .param("s", sender)
                .param("r", recipient)
                .query(Boolean.class)
                .single();
    }

    /** Whether the request was declined before {@code cutoff}, so it may be sent again. */
    private boolean declinedBefore(long sender, long recipient, Instant cutoff) {
        return jdbc.sql("""
                        SELECT EXISTS (SELECT 1 FROM friend_requests
                                       WHERE sender_id = :s AND recipient_id = :r AND declined_at < :cutoff)
                        """)
                .param("s", sender)
                .param("r", recipient)
                .param("cutoff", at(cutoff))
                .query(Boolean.class)
                .single();
    }

    private static Request request(ResultSet rs, int row) throws SQLException {
        return new Request(rs.getLong("id"), rs.getString("display_name"), rs.getInt("mutual_friends"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant());
    }

    /** The first two names, for "Friends with Ada and Bob". */
    private static List<String> names(Array array) throws SQLException {
        return array == null ? List.of() : Arrays.stream((String[]) array.getArray()).limit(2).toList();
    }

    private static OffsetDateTime at(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
