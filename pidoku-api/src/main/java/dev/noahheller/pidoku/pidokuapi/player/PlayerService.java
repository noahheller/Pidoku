package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.puzzle.ShareCodeGenerator;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Optional;

/**
 * Maps Firebase ID tokens to players. The token has already been verified by Spring Security (see
 * SecurityConfig); its subject is the Firebase uid.
 */
@Service
public class PlayerService {

    private final PlayerRepository players;
    private final ShareCodeGenerator codes;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final SolveLogService solveLogs;

    public PlayerService(PlayerRepository players, ShareCodeGenerator codes, JdbcClient jdbc, Clock clock,
                         SolveLogService solveLogs) {
        this.players = players;
        this.codes = codes;
        this.jdbc = jdbc;
        this.clock = clock;
        this.solveLogs = solveLogs;
    }

    /**
     * The player a token belongs to, created on their first request. A player signed in with
     * Google who hasn't picked a display name gets their Google account's name (see
     * {@link #nameFromGoogle}). A Google sign-in is recorded (see {@link #noteGoogle}).
     */
    @Transactional
    public Player forToken(Jwt token) {
        String uid = token.getSubject();
        Player player = players.findByFirebaseUid(uid).orElseGet(() -> {
            players.insertIfAbsent(uid);
            return players.findByFirebaseUid(uid).orElseThrow();
        });
        if (player.getDisplayName() == null) {
            nameFromGoogle(token).ifPresent(player::rename);
        }
        noteGoogle(player, token);
        return player;
    }

    /**
     * Records that the player is signed in with Google, the first time a token says so: only they
     * are ranked on leaderboards. A player linked from anonymous keeps their uid, so the next
     * request after linking marks the same row. Never unmarked: signing out gives the browser a
     * new anonymous player rather than changing this one.
     */
    private void noteGoogle(Player player, Jwt token) {
        if (!player.isGoogle() && FirebaseTokens.isGoogle(token)) {
            player.markGoogle(clock.instant());
        }
    }

    /**
     * The Google account's name as a display name: cut to {@value DisplayName#MAX_LENGTH}
     * characters if longer, and none if it still isn't allowed. Empty for anonymous accounts.
     */
    static Optional<DisplayName> nameFromGoogle(Jwt token) {
        return FirebaseTokens.googleName(token).flatMap(name -> {
            String stripped = name.strip();
            int max = Math.min(stripped.codePointCount(0, stripped.length()), DisplayName.MAX_LENGTH);
            try {
                return Optional.of(DisplayName.of(stripped.substring(0, stripped.offsetByCodePoints(0, max))));
            } catch (InvalidDisplayNameException e) {
                return Optional.empty();
            }
        });
    }

    /**
     * The player a token belongs to, as they see themselves: created if needed, and given a friend
     * code if they don't have one yet.
     */
    @Transactional
    public Player me(Jwt token) {
        Player player = forToken(token);
        if (player.getFriendCode() != null) {
            return player;
        }
        players.assignFriendCode(player.getId(), codes.nextUnused("friend code", players::existsByFriendCode));
        // Assigned now or by a request that got there first; either way it's set.
        return players.findById(player.getId()).orElseThrow();
    }

    /**
     * Changes the display name, profile visibility and/or history visibility of the player a token
     * belongs to, creating the player if needed. Null leaves that one as it is; with all null, the
     * missing name is refused. All are checked before any changes.
     *
     * @throws InvalidDisplayNameException       if the name isn't allowed (see {@link DisplayName})
     * @throws InvalidProfileVisibilityException if a visibility isn't a {@link ProfileVisibility} id
     */
    @Transactional
    public Player update(Jwt token, String displayName, String profileVisibility, String historyVisibility) {
        boolean nothingElse = profileVisibility == null && historyVisibility == null;
        DisplayName name = displayName != null || nothingElse ? DisplayName.of(displayName) : null;
        ProfileVisibility profile = profileVisibility == null ? null : ProfileVisibility.fromId(profileVisibility);
        ProfileVisibility history = historyVisibility == null ? null : ProfileVisibility.fromId(historyVisibility);
        Player player = me(token);
        if (name != null) {
            player.rename(name);
        }
        if (profile != null) {
            player.setProfileVisibility(profile);
        }
        if (history != null) {
            player.setHistoryVisibility(history);
        }
        return player;
    }

    /**
     * The player a token belongs to, if there is a token and its player exists. For endpoints
     * that work without sign-in and shouldn't create players. Records a Google sign-in like
     * {@link #forToken}, so a player who just linked their account is ranked on the very
     * leaderboard they look at next.
     */
    @Transactional
    public Optional<Player> find(Jwt tokenOrNull) {
        return Optional.ofNullable(tokenOrNull).flatMap(token -> players.findByFirebaseUid(token.getSubject())
                .map(player -> {
                    noteGoogle(player, token);
                    return player;
                }));
    }

    /**
     * Moves an anonymous player into the Google player a token belongs to, then deletes the
     * anonymous one. This is for signing in with Google in a browser that was already playing
     * anonymously, when that Google account already has a player from another device: the browser
     * switches to it, and what it played anonymously comes along.
     *
     * <ul>
     *     <li>Attempts and analytics events move. Leaderboards and streaks are computed from attempts,
     *     so the anonymous solves rank under the Google player from then on. Where both have an
     *     unfinished attempt at the same puzzle, the Google player's is kept.</li>
     *     <li>Friendships move, except one between the two players and ones the Google player
     *     already has. So do friend requests, except ones between the two and ones to people
     *     they're now friends with.</li>
     *     <li>Practice drills and finished lessons move. Where both have an unfinished drill of the
     *     same technique, the Google player's is kept.</li>
     *     <li>A supporter badge carries over (the longer of the two), as do Ko-fi payments and
     *     an unused supporter code if the Google player has none.</li>
     *     <li>Parties they host or are in move, except where both are in the same one; an open
     *     lobby of theirs closes if the Google player has one open too.</li>
     *     <li>The anonymous player's display name is taken only if the Google player has none.</li>
     * </ul>
     *
     * Does nothing if the anonymous player doesn't exist (never played, or already merged), so a
     * retried merge is harmless.
     *
     * @param token     the signed-in player's token, which must be a Google sign-in
     * @param anonymous the anonymous account's verified token
     * @throws InvalidMergeException if {@code token} isn't a Google sign-in or {@code anonymous}
     *                               isn't an anonymous one
     */
    @Transactional
    public void mergeAnonymous(Jwt token, Jwt anonymous) {
        if (!FirebaseTokens.isGoogle(token)) {
            throw new InvalidMergeException("Sign in with Google to take over another player's games.");
        }
        if (!FirebaseTokens.isAnonymous(anonymous)) {
            throw new InvalidMergeException("Only an anonymous player can be moved into your account.");
        }
        if (anonymous.getSubject().equals(token.getSubject())) {
            return;
        }
        Optional<Player> source = players.findByFirebaseUid(anonymous.getSubject());
        if (source.isEmpty()) {
            return;
        }
        Player into = forToken(token);
        long from = source.get().getId();
        long to = into.getId();
        // Lock both, in id order, so two merges (or a merge and a delete) can't interleave.
        jdbc.sql("SELECT id FROM players WHERE id IN (:from, :to) ORDER BY id FOR UPDATE")
                .param("from", from).param("to", to).query(Long.class).list();

        if (into.getDisplayName() == null && source.get().getDisplayName() != null) {
            try {
                into.rename(DisplayName.of(source.get().getDisplayName()));
            } catch (InvalidDisplayNameException e) {
                // Allowed when it was picked but not under today's rules: the Google player stays unnamed.
            }
        }
        jdbc.sql("""
                        UPDATE players t SET
                            supporter_since = LEAST(t.supporter_since, f.supporter_since),
                            supporter_until = CASE
                                WHEN t.supporter_since IS NULL THEN f.supporter_until
                                WHEN t.supporter_until IS NULL OR f.supporter_until IS NULL THEN NULL
                                ELSE GREATEST(t.supporter_until, f.supporter_until) END
                        FROM players f
                        WHERE t.id = :to AND f.id = :from AND f.supporter_since IS NOT NULL
                        """)
                .param("from", from).param("to", to).update();
        // A shadow ban (V20) comes along with the games, or moving them would unhide them.
        jdbc.sql("""
                        UPDATE players t SET banned_at = COALESCE(t.banned_at, f.banned_at)
                        FROM players f
                        WHERE t.id = :to AND f.id = :from AND f.banned_at IS NOT NULL
                        """)
                .param("from", from).param("to", to).update();

        // Where both are in the same party the Google player's race is the one that stands, as their
        // membership does below (one attempt per puzzle per party: attempts_party_puzzle_key, V28). The
        // anonymous player's attempts there leave it: unfinished ones are deleted, their clock being
        // the party's; solves stay on the puzzle's leaderboard and in history.
        String inSharedParty = """
                a.player_id = :from AND a.party_id IS NOT NULL
                AND EXISTS (SELECT 1 FROM party_members t WHERE t.party_id = a.party_id AND t.player_id = :to)""";
        jdbc.sql("DELETE FROM attempts a WHERE a.completed_at IS NULL AND " + inSharedParty)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE attempts a SET party_id = NULL WHERE " + inSharedParty)
                .param("from", from).param("to", to).update();
        // At most one unfinished attempt per puzzle (attempts_open_key): keep the Google player's.
        jdbc.sql("""
                        DELETE FROM attempts a
                        WHERE a.player_id = :from AND a.completed_at IS NULL
                          AND EXISTS (SELECT 1 FROM attempts b
                                      WHERE b.player_id = :to AND b.puzzle_id = a.puzzle_id AND b.completed_at IS NULL)
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE attempts SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("UPDATE events SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        // Practice: at most one unfinished drill per technique (drill_attempts_open_key), so keep the
        // Google player's. A lesson either of them finished stays finished.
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
        jdbc.sql("DELETE FROM lesson_completions WHERE player_id = :from").param("from", from).update();
        jdbc.sql("UPDATE kofi_payments SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("""
                        UPDATE supporter_codes SET player_id = :to
                        WHERE player_id = :from AND NOT EXISTS (SELECT 1 FROM supporter_codes WHERE player_id = :to)
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("DELETE FROM supporter_codes WHERE player_id = :from").param("from", from).update();

        // Both directions of each of the anonymous player's friendships, as FriendService keeps them.
        jdbc.sql("""
                        INSERT INTO friendships (player_id, friend_id, created_at)
                        SELECT :to, friend_id, created_at FROM friendships WHERE player_id = :from AND friend_id <> :to
                        UNION ALL
                        SELECT player_id, :to, created_at FROM friendships WHERE friend_id = :from AND player_id <> :to
                        ON CONFLICT (player_id, friend_id) DO NOTHING
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("DELETE FROM friendships WHERE player_id = :from OR friend_id = :from").param("from", from).update();
        // Friend requests either way, except ones between the two players and ones to or from
        // someone the Google player is now friends with. Where both asked the same player, the
        // Google player's request is kept.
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
        jdbc.sql("DELETE FROM friend_requests WHERE sender_id = :from OR recipient_id = :from").param("from", from).update();
        // Their sends of the last day still count toward the daily limit (V29).
        jdbc.sql("UPDATE friend_request_sends SET sender_id = :to WHERE sender_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("""
                        DELETE FROM friend_requests r
                        WHERE (r.sender_id = :to OR r.recipient_id = :to)
                          AND EXISTS (SELECT 1 FROM friendships f
                                      WHERE f.player_id = r.sender_id AND f.friend_id = r.recipient_id)
                        """)
                .param("to", to).update();

        // Parties (V24, V25). At most one open lobby per host: the Google player's stays open. Where
        // both are in the same party, the Google player stays in it; their co-op moves all count.
        jdbc.sql("""
                        UPDATE parties SET status = 'CANCELLED'
                        WHERE host_id = :from AND status = 'LOBBY'
                          AND EXISTS (SELECT 1 FROM parties WHERE host_id = :to AND status = 'LOBBY')
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE parties SET host_id = :to WHERE host_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("""
                        DELETE FROM party_members m
                        WHERE m.player_id = :from
                          AND EXISTS (SELECT 1 FROM party_members t WHERE t.party_id = m.party_id AND t.player_id = :to)
                        """)
                .param("from", from).param("to", to).update();
        jdbc.sql("UPDATE party_members SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();
        jdbc.sql("UPDATE coop_moves SET player_id = :to WHERE player_id = :from").param("from", from).param("to", to).update();

        jdbc.sql("DELETE FROM players WHERE id = :from").param("from", from).update();
    }

    /**
     * Deletes the player a token belongs to and everything kept about them: their attempts (so
     * their times leave every leaderboard) with their solve logs, their analytics events, their practice drills and lessons, their friendships and friend requests in both directions (and the log of requests they sent), their party memberships and co-op moves, their
     * supporter code and Ko-fi payment records, and the player itself. Does nothing if the player doesn't exist, so deleting twice is harmless. The Firebase
     * account is deleted by the app, which holds the sign-in.
     */
    @Transactional
    public void delete(Jwt token) {
        players.findByFirebaseUid(token.getSubject()).ifPresent(player -> {
            long id = player.getId();
            jdbc.sql("DELETE FROM friendships WHERE player_id = :id OR friend_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM friend_requests WHERE sender_id = :id OR recipient_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM friend_request_sends WHERE sender_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM events WHERE player_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM drill_attempts WHERE player_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM lesson_completions WHERE player_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM supporter_codes WHERE player_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM kofi_payments WHERE player_id = :id").param("id", id).update();
            // Supporters' solve logs (V22) belong to their attempts, so they go first.
            solveLogs.deleteFor(id);
            jdbc.sql("DELETE FROM attempts WHERE player_id = :id").param("id", id).update();
            // Parties: they leave every party (their co-op digits stay on its boards, uncredited),
            // and ones they host lose their host, closing if not started yet.
            jdbc.sql("DELETE FROM coop_moves WHERE player_id = :id").param("id", id).update();
            jdbc.sql("DELETE FROM party_members WHERE player_id = :id").param("id", id).update();
            jdbc.sql("""
                            UPDATE parties SET host_id = NULL,
                                status = CASE WHEN status = 'LOBBY' THEN 'CANCELLED' ELSE status END
                            WHERE host_id = :id
                            """)
                    .param("id", id).update();
            jdbc.sql("DELETE FROM players WHERE id = :id").param("id", id).update();
        });
    }
}
