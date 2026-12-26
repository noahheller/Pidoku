package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;

import java.util.ArrayList;
import java.util.List;

/**
 * A solve as its right digits, in the order they were found, and how long each took: for stats across
 * many solves (the supporters' Lab). It runs no solver, so unlike {@link SolveComparison} it's cheap,
 * and says nothing about what a digit needed.
 *
 * @param digits   the first time each cell got its right digit, in order
 * @param complete every cell the player had to fill is there, all from one unbroken log, so the
 *                 digits show how full the board was at any time
 */
public record SolvePace(List<Digit> digits, boolean complete) {

    /**
     * A right digit, the first time it went in.
     *
     * @param t      the game clock (ms)
     * @param cell   row-major index
     * @param paceMs the time it took: since the move before, less any notes pass. Digits found
     *               together (written within {@link SolveComparison#BURST_MS} of each other, as there)
     *               share the whole time, the think before the first and the writing of the rest, so
     *               the paces add up to the time spent. Null when that time says little about the digit: the
     *               solve's first (reading the board), after a hint, a wrong digit, an erase or a gap
     *               in the log, and any found together with one of those
     */
    public record Digit(long t, int cell, int digit, Long paceMs) {
    }

    public SolvePace {
        digits = List.copyOf(digits);
    }

    /**
     * @param givens      row-major, 0 for empty
     * @param solution    the same
     * @param placements  the player's digits and erases, in order
     * @param hints       the times of hint steps, in order
     * @param notesPasses when they filled in notes across the board; empty for never, or not known
     */
    public static SolvePace of(int[] givens, int[] solution, List<Placement> placements, List<Long> hints, List<NotesSpan> notesPasses) {
        boolean[] found = new boolean[givens.length];
        int toFill = 0;
        for (int v : givens) if (v == PidokuRules.EMPTY) toFill++;

        List<Digit> digits = new ArrayList<>();
        // The digits being found together: they're added once it's known how many share the think.
        List<Placement> together = new ArrayList<>();
        Long think = null;
        boolean resumed = false;
        // Whether the time since `previous` is the think of the next digit.
        boolean clean = false;
        long previous = 0;
        int nextHint = 0;
        for (Placement p : placements) {
            if (p.isResumed() || p.isErase() || p.digit() != solution[p.cell()]) {
                flush(digits, together, think);
                resumed |= p.isResumed();
                clean = false;
                previous = Math.max(previous, p.t());
                continue;
            }
            if (found[p.cell()]) {
                // The same digit again (erased and rewritten): not a find, and the next one's think starts here.
                flush(digits, together, think);
                clean = false;
                previous = p.t();
                continue;
            }
            found[p.cell()] = true;
            boolean hinted = false;
            while (nextHint < hints.size() && hints.get(nextHint) <= p.t()) {
                hinted = true;
                nextHint++;
            }
            long ms = Math.max(0, p.t() - previous - notesMs(notesPasses, previous, p.t()));
            boolean joins = !together.isEmpty() && !hinted && ms < SolveComparison.BURST_MS;
            if (!joins) {
                flush(digits, together, think);
                think = clean && !hinted ? ms : null;
            } else if (think != null) {
                think += ms;
            }
            together.add(p);
            clean = true;
            previous = p.t();
        }
        flush(digits, together, think);
        return new SolvePace(digits, !resumed && digits.size() == toFill);
    }

    private static void flush(List<Digit> digits, List<Placement> together, Long think) {
        if (together.isEmpty()) return;
        Long pace = think == null ? null : Long.valueOf(think / together.size());
        for (Placement p : together) digits.add(new Digit(p.t(), p.cell(), p.digit(), pace));
        together.clear();
    }

    /** How much of the time between two moves went on notes passes. */
    private static long notesMs(List<NotesSpan> passes, long from, long to) {
        long ms = 0;
        for (NotesSpan s : passes) ms += Math.max(0, Math.min(to, s.to()) - Math.max(from, s.from()));
        return ms;
    }
}
