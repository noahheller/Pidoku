package dev.noahheller.pidoku.pidokuapi.leaderboard;

/**
 * Which solves a leaderboard ranks.
 *
 * @param friendsOnly only the viewer's and their friends' (needs a signed-in viewer)
 * @param cleanOnly   only solves with no mistakes and no hints. Still each player's first solve: a
 *                    clean replay after a solve with mistakes doesn't count
 * @param autoNotes   also solves that used Auto notes. Without it they're left out, except the
 *                    viewer's own: a marker, not a penalty, but hidden by default so the board first
 *                    compares solves that kept their own notes
 */
public record LeaderboardFilter(boolean friendsOnly, boolean cleanOnly, boolean autoNotes) {
}
