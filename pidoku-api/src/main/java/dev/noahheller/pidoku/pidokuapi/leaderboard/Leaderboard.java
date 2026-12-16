package dev.noahheller.pidoku.pidokuapi.leaderboard;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;

import java.time.LocalDate;
import java.util.List;

/**
 * The fastest solves of one puzzle: a daily, or any puzzle opened by its share code.
 *
 * @param date        the date the puzzle is the daily for; null if it isn't a daily
 * @param shareCode   the puzzle's share code, for its link
 * @param friendsOnly whether only the viewer and their friends are ranked
 * @param cleanOnly   whether only solves with no mistakes and no hints are ranked
 * @param autoNotesShown whether solves that used Auto notes are ranked; when false only the
 *                    viewer's own such solve is
 * @param total       how many players are ranked, including any beyond {@code entries}
 * @param entries     the fastest, best first, at most {@link LeaderboardService#TOP} of them
 * @param you          the viewer's own entry, also when it's beyond {@code entries}; null if they
 *                     haven't solved it (or aren't signed in)
 * @param fastestClean the fastest solve with no mistakes and no hints, also when beyond
 *                     {@code entries}; null if there's none
 * @param signInToRank the viewer hasn't signed in with Google, so only they and their friends see
 *                     their solve here: the game asks them to sign in to be ranked for everyone.
 *                     False when signed out.
 */
public record Leaderboard(LocalDate date, Difficulty difficulty, String shareCode, boolean friendsOnly, boolean cleanOnly,
                          boolean autoNotesShown, int total,
                          List<Entry> entries, Entry you, Entry fastestClean, boolean signInToRank) {

    /**
     * One player's ranked solve: their first finished attempt at the puzzle.
     *
     * @param rank        1 for the fastest; equal times share a rank
     * @param displayName null if the player hasn't picked one
     * @param profileId   the player's id, for {@code GET /api/players/{id}/profile}, if the viewer may
     *                    see their profile (it's theirs, it's public, or a friend's shown to friends);
     *                    null otherwise
     * @param elapsedMs   the solve time: the game's timer, or the server's for solves without one
     * @param penaltyMs   added to {@code elapsedMs} for mistakes and hints; the sum is what's ranked
     * @param hintsUsed   hint steps revealed
     * @param autoNotesUsed the player used Auto notes (Expert and Fiendish). A marker only: no
     *                    penalty, and it doesn't keep a solve off the clean ranking
     * @param late        the solve was sent late, so its time is partly the client's claim
     * @param you          this is the viewer's own solve
     * @param fastestClean the fastest solve with no mistakes and no hints on this board (ties all count)
     * @param supporter    the player supports Pidoku on Ko-fi, for a badge by their name. Never affects the rank.
     * @param playerId     the player's id, for sending them a friend request; only for viewers signed
     *                     in with Google (who may send one), and never on their own entry. Unlike
     *                     {@code profileId} it's given for private profiles too: a request is
     *                     something they can decline, and it opens nothing.
     * @param friend       the player is one of the viewer's friends
     */
    public record Entry(int rank, String displayName, Long profileId, long elapsedMs, long penaltyMs, int mistakes,
                        int hintsUsed, boolean autoNotesUsed, boolean late, boolean you, boolean fastestClean, boolean supporter,
                        Long playerId, boolean friend) {
    }
}
