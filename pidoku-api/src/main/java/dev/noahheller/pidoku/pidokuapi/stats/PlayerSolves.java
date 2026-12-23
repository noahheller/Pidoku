package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;

import java.time.Instant;
import java.util.List;

/**
 * Every puzzle the signed-in player has finished, a row each, for the stats page and the Lab: the
 * browser does the sums, so changing a filter or a setting asks for nothing.
 *
 * @param supporter    whether they get the page's controls and the Lab
 * @param unfinishedMs time spent on puzzles they haven't finished, as last saved
 * @param truncated    they've finished more than {@link SolvesService#MAX_SOLVES}; only the latest are here
 * @param solves       oldest first, replays too (see {@link Solve#counts})
 */
public record PlayerSolves(boolean supporter, int currentStreak, int bestStreak, long unfinishedMs, boolean truncated,
                           List<Solve> solves) {

    /**
     * @param daily            the puzzle is (or was) a date's daily
     * @param random           it's from the random pool and never became a daily
     * @param race             it was solved in a party race, on a clock that doesn't pause
     * @param gameMs           the game's own timer, before penalties
     * @param digits           how many digits the player had to write
     * @param counts           it's the player's first solve of the puzzle, as leaderboards rank it:
     *                         what averages are taken over. A replay, or a daily solved before its
     *                         date began, only counts as time played
     */
    public record Solve(String shareCode, Difficulty difficulty, boolean daily, boolean random, boolean race, Instant completedAt,
                        long gameMs, long mistakePenaltyMs, long hintPenaltyMs, int mistakes, int hintsUsed, boolean autoNotes,
                        int digits, boolean counts) {
    }
}
