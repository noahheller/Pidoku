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
     * @param stuck        where they got stuck (see {@link Stuck})
     * @param moves        every digit and erase, in order; null without a supporter badge
     * @param hints        when hint steps were taken, on the game clock; null without a supporter badge
     * @param tips         a way on from where the player was stuck longest and then found it themselves (see
     *                     {@link Tip}), longest first; null without a supporter badge
     * @param notesPasses  where they filled in notes across the board, left out of their thinks (see
     *                     {@link NotesPass}); found in notes sent, or in those sent with a kept solve
     *                     earlier; null without a supporter badge
     * @param notStuck     the times of the moves they said they weren't stuck before, as this answer
     *                     leaves them out: those just sent, or else the ones kept with the solve; null
     *                     without a supporter badge
     * @param kept         this is the solve kept with their account, so it has their {@code notStuck} and
     *                     another device doesn't need telling
     * @param notesKnown   it's known when they filled in notes across the board (even if they never did).
     *                     When it isn't, time spent on that can look like being stuck
     * @param otherTips    the same for the moments that ended in a hint or a wrong digit, longest
     *                     first: at most three with {@code tips}, the longest of them all. Apart
     *                     because a page cached from before takes every one of {@code tips} for a
     *                     digit the player found; null without a supporter badge
     */
    public record Yours(String source, boolean partial, boolean complete, Think longestThink, Stuck stuck, List<YourMove> moves,
                        List<Long> hints, List<Tip> tips, List<NotesPass> notesPasses, List<Long> notStuck, boolean kept,
                        boolean notesKnown, List<Tip> otherTips) {
    }

    /**
     * A stretch with no digits in which the player put notes into at least half the empty cells: a
     * way of working, not being stuck.
     *
     * @param move index into {@code moves} of the move it came before
     * @param from the game clock at its first note
     * @param to   and at its last
     */
    public record NotesPass(int move, long from, long to) {
    }

    /**
     * Where the player got stuck: a long think before a digit of their own, a digit after a hint,
     * or a long think that ended in a wrong guess ({@code SolveComparison.Stuck}). How often and the
     * longest for anyone; every time for a supporter.
     *
     * @param count        how many times
     * @param eliminations how many of those were where the singles had run out and the board needed an elimination
     * @param longest      the longest; null when they never got stuck
     * @param moments      every one, longest first; null without a supporter badge
     * @param thresholdMs  a find this slow, a digit, counts as being stuck: twice the player's usual and 30 s at least
     */
    public record Stuck(int count, int eliminations, StuckMoment longest, List<StuckMoment> moments, long thresholdMs) {
    }

    /**
     * @param move        index into {@code moves}: the digit, or for a guess the wrong digit
     * @param t           the game clock when that move went in
     * @param thinkMs     the think before it
     * @param unstuck     how they got going again: {@code found}, {@code hint} or {@code guess}
     * @param wayOn       the easiest move on the board then (by their digits and the eliminations
     *                    credited so far, not their notes), e.g. {@code NAKED_PAIR}; null if none
     * @param elimination no single was open then: the board needed an elimination
     * @param digits      digits found together, written in a quick run (1 but for such a find)
     */
    public record StuckMoment(int move, long t, int cell, long thinkMs, String unstuck, String wayOn, boolean elimination, int digits) {
    }

    /**
     * The easiest move open just before one of the player's longest stuck moments ended.
     *
     * @param move     index into {@code moves} of the digit the think came before: the player's own,
     *                 the one a hint led to, or a wrong one
     * @param sameCell the move fills the cell the player went on to fill, with its digit (never for a wrong digit)
     * @param easier   the move is easier than what the player's digit needed (never for a wrong digit)
     * @param step     the move, as a walkthrough step, on the board as the player had it then
     *                 ({@code notes} are the candidates as they could have been, when the move needs them)
     * @param then     the solver's moves after {@code step}, up to the first that places a digit
     *                 (each with {@code then} empty). Only for frontends from before 2026-12-23,
     *                 which moved the tip on along these themselves; the engine does it now ({@code skipped})
     * @param board    the right digits on the board then, to try the move on (with {@code step.notes},
     *                 or the digits alone when that's null)
     * @param answers  every move that counts as finding it there: any single for a digit, every
     *                 move of its technique for an elimination
     * @param skipped  the solver's eliminations before this move that the player's notes already
     *                 showed, so the tip moved on past them; 0 when it's the easiest move
     */
    public record Tip(int move, boolean sameCell, boolean easier, Step step, List<Tip> then, int[] board, List<Answer> answers, int skipped) {
    }

    /**
     * A move that answers a tip when the player tries it: a digit in a cell, or candidates taken out.
     *
     * @param cell         the cell filled, or null for an elimination
     * @param digit        its digit, or null for an elimination
     * @param eliminations the candidates taken out, or null for a digit
     */
    public record Answer(Integer cell, Integer digit, List<CandidateRef> eliminations) {
    }

    /**
     * What the board offered just before one of the player's moves, on the board as they had it.
     *
     * @param easiest the easiest move's technique, e.g. {@code HIDDEN_SINGLE_BOX}; null if none makes progress
     * @param cell    the cell it fills, or null for an elimination
     * @param digit   its digit, or null for an elimination
     * @param options how many cells a single could fill (0: the easiest move is an elimination)
     */
    public record Before(String easiest, Integer cell, Integer digit, int options) {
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
     * @param removed  for each of {@code found}, the candidates it removed. {@code check} has them
     *                 set against the player's notes: only an elimination their notes show is theirs
     *                 (a lucky guess gets past one without making it)
     * @param hintSteps for a correct digit new to the board, the hint steps taken since the last one
     *                  (a hint stays up until it's used, so they go to the next right digit); else 0
     * @param before    for a digit, what the board offered just before it; null for an erase, a
     *                  digit written again, or one the analysis didn't get to
     * @param cheapest  a direct digit no costlier than the cheapest single open: the easiest move there was
     * @param check     for a correct digit, what the player's notes back up of it (see {@link Check}); else null
     * @param mistake   for a wrong digit, why it was wrong (see {@link Mistake}); else null
     */
    public record YourMove(long t, int cell, int digit, boolean correct, String strategy, boolean direct, long thinkMs,
                           String placedBy, List<String> found, List<List<CandidateRef>> removed, int hintSteps,
                           Before before, boolean cheapest, Check check, Mistake mistake) {
    }

    /**
     * What the player's notes back up of the eliminations credited to them ({@code SolveComparison.NotesCheck}).
     *
     * @param credited the eliminations their notes showed by this digit and hadn't at the one before
     * @param unshown  the digit's {@code strategy}, an elimination, when their notes still held
     *                 something it rules out; null otherwise, and when there's no telling (no notes
     *                 sent, or none in those cells)
     * @param tried    for a digit that needed an elimination their notes don't show, the wrong digit
     *                 they guessed in the cell last before it; null if they didn't. Needs no notes
     */
    public record Check(List<String> credited, String unshown, Integer tried) {
    }

    /**
     * Why a wrong digit was wrong, going by the digits on the board then ({@code SolveComparison.Mistake}).
     *
     * @param why          {@code slip} (a row, column or box already held every copy of the digit),
     *                     {@code guess} (the board still allowed it: a guess, or a misread) or
     *                     {@code unknown} (digits that aren't in the log may have ruled it out)
     * @param clash        for a slip, that row, column or box; else null
     * @param againstNotes for a guess, the player's own notes in the cell had ruled the digit out;
     *                     false without notes sent
     */
    public record Mistake(String why, UnitRef clash, boolean againstNotes) {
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
