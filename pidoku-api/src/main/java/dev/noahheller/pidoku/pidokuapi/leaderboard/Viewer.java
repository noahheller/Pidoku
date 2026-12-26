package dev.noahheller.pidoku.pidokuapi.leaderboard;

import dev.noahheller.pidoku.pidokuapi.player.Player;

/**
 * Who's looking at a leaderboard: their own solve is marked, and their friends' are shown to them.
 *
 * @param playerId null when signed out
 * @param google   they've signed in with Google, which ranking for everyone and friend requests need
 */
public record Viewer(Long playerId, boolean google) {

    static final Viewer SIGNED_OUT = new Viewer(null, false);
    /** No player's id, so conditions on the viewer hold for no one. */
    private static final long NO_ONE = -1;

    static Viewer of(Player player) {
        return new Viewer(player.getId(), player.isGoogle());
    }

    boolean signedIn() {
        return playerId != null;
    }

    boolean is(long otherPlayerId) {
        return signedIn() && playerId == otherPlayerId;
    }

    /** For {@code :viewerId} in SQL. */
    long idForSql() {
        return signedIn() ? playerId : NO_ONE;
    }
}
