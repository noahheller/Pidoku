package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.UnitRef;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;

import java.util.List;

/**
 * How a puzzle solves, for a player who has solved it: the route the engine's human solver takes.
 * The summary is for everyone; the steps themselves are a thank-you for supporters.
 *
 * @param size            the board's size
 * @param givens          the puzzle, flat and row-major, 0 for empty
 * @param hardestStrategy the hardest technique it needs (highest tier, then cost), e.g. {@code X_WING}
 * @param stepCount       steps in the solve
 * @param bottlenecks     steps taken when a single could fill a couple of cells at most
 * @param techniques      the techniques it needs and how often, cheapest first
 * @param hardestStep     the index of the hardest step in the solve
 * @param supporter       the player has a supporter badge, so {@code steps} is filled in
 * @param steps           every step, in order; null for a player without a supporter badge
 * @param yours           the player's own solve set against the solver's, when there's a log of it
 *                        (sent by their browser, or kept for a supporter); null otherwise
 */
public record PuzzleBreakdown(
        String shareCode,
        Difficulty difficulty,
        int size,
        int[] givens,
        String hardestStrategy,
        int stepCount,
        int bottlenecks,
        List<Technique> techniques,
        int hardestStep,
        boolean supporter,
        List<Step> steps,
        Yours yours
) {

    /**
     * The player's solve: for each digit they wrote, what the board needed for it then (see
     * {@code SolveComparison}). A supporter gets every move; anyone else just their longest think.
     *
     * @param source       {@code device} (the log the browser sent) or {@code account} (the one kept for a supporter)
     * @param partial      the log doesn't cover every empty cell (part of the solve was on another device)
     * @param complete     every digit was analysed in the time allowed; if not, the hardest are unlabelled
     * @param longestThink the correct digit the player took longest over; null if there's none
     * @param moves        every digit and erase, in order; null without a supporter badge
     * @param hints        when hint steps were taken, on the game clock; null without a supporter badge
     * @param tips         what to look for where the player spent longest (see {@link Tip}); null without a supporter badge
     */
    public record Yours(String source, boolean partial, boolean complete, Think longestThink, List<YourMove> moves,
                        List<Long> hints, List<Tip> tips) {
    }

    /**
     * The easiest move open just before one of the player's longest thinks.
     *
     * @param move     index into {@code moves} of the digit the think came before
     * @param sameCell the move fills the cell the player went on to fill
     * @param easier   the move is easier than what the player's digit needed
     * @param step     the move, as a walkthrough step, on the board as the player had it then
     *                 ({@code notes} are the candidates as they could have been, when the move needs them)
     */
    public record Tip(int move, boolean sameCell, boolean easier, Step step) {
    }

    /**
     * @param t        the game clock when the digit went in
     * @param thinkMs  how long since the previous digit or erase
     * @param strategy what the board needed for it, e.g. {@code NAKED_PAIR}; null if unknown
     * @param direct   a single placed it straight away; otherwise {@code strategy} is the hardest
     *                 technique the solver needed to get there
     */
    public record Think(long t, long thinkMs, int cell, String strategy, boolean direct) {
    }

    /**
     * @param digit    the digit written, 0 for an erase
     * @param correct  the solution's digit
     * @param strategy for a correct digit, as in {@link Think}; for a wrong one, the move the board
     *                 needed then; null for an erase or if unknown
     * @param placedBy for a correct digit new to the board, the single that filled its cell; else null
     * @param found    the eliminations credited to this digit (one technique each), found on the way
     *                 to it and carried on to later digits; with {@code placedBy}, the player's
     *                 technique counts, comparable step for step with the solver's
     */
    public record YourMove(long t, int cell, int digit, boolean correct, String strategy, boolean direct, long thinkMs,
                           String placedBy, List<String> found) {
    }

    /**
     * @param strategy the engine's name for it, e.g. {@code NAKED_PAIR}
     * @param tier     its tier
     * @param count    how many steps used it
     */
    public record Technique(String strategy, String tier, int count) {
    }

    /**
     * One step: the move in the shape of a hint's last step ({@link PracticeResponses.Step}), plus
     * where it sits in the solve.
     *
     * @param key     worth stopping at: an elimination, the single it opens up, a bottleneck or the hardest step
     * @param options cells a single could fill at this point; 0 for an elimination
     * @param notes   the solver's candidates before the step (bit {@code 1 << digit}) when the step
     *                needs them; null when the digits alone show it
     */
    public record Step(String strategy, List<UnitRef> units, List<Integer> pattern, List<Integer> blockers,
                       Integer cell, Integer digit, List<CandidateRef> eliminations, String text,
                       boolean key, int options, int[] notes) {

        static Step of(PracticeResponses.Step move, boolean key, int options, int[] notes) {
            return new Step(move.strategy(), move.units(), move.pattern(), move.blockers(), move.cell(), move.digit(),
                    move.eliminations(), move.text(), key, options, notes);
        }
    }
}
