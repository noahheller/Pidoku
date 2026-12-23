package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;

import java.time.Instant;
import java.util.List;

/**
 * Which techniques keep holding a supporter up, and which they get past on their own, across their
 * kept solves (the engine's {@code SolvePatterns}, which has the evidence each one needs).
 *
 * @param counted      solves read for this
 * @param notesUnknown solves left out because it isn't known when the player filled in notes, so
 *                     time spent on that would look like being stuck
 * @param unread       solves left out because the time allowed ran out, the oldest ones
 * @param enough       some technique came up often enough to say anything; if not, both lists are
 *                     empty because it's too early to tell, not because nothing holds them up
 * @param wins         techniques they reliably get past on their own, cheapest first
 * @param heldUpBy     techniques that keep holding them up, cheapest first
 */
public record PlayerPatterns(int counted, int notesUnknown, int unread, boolean enough, List<Technique> wins, List<Technique> heldUpBy) {

    /**
     * @param strategy  the engine's name for it, e.g. {@code NAKED_PAIR}
     * @param times     how often a digit of theirs needed it
     * @param heldUp    how many of those held them up: a hint, or a think well past what counts as stuck
     * @param own       how many they got past on their own. The rest are neither
     * @param puzzles   in how many puzzles it came up
     * @param elsewhere for one that holds them up, how often (0 to 1) techniques about as hard or
     *                  harder did on puzzles like these; null for a win
     * @param examples  for one that holds them up, one or two solves in which it did, newest first
     */
    public record Technique(String strategy, int times, int heldUp, int own, int puzzles, Double elsewhere, List<Example> examples) {
    }

    /** A solve to check the claim against: its breakdown is at {@code /p/{shareCode}/breakdown}. */
    public record Example(String shareCode, Difficulty difficulty, Instant completedAt) {
    }
}
