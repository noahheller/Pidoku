package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.searching.Unit;

import java.util.Arrays;
import java.util.List;
import java.util.function.IntPredicate;

/**
 * Every digit on the board just before a move, wrong ones too, as far as the log tells. Past a
 * {@link Placement#RESUMED} marker it may not tell: digits can have gone in (or wrong ones been
 * put right) on another device, and only what's been written here since is certain.
 *
 * @param sure  the digits certain to be there (row-major)
 * @param maybe the digits that may be, bit {@code 1 << digit}: the same ones when there's no doubt
 */
record WrittenDigits(int[] sure, int[] maybe) {

    /** Before {@code placements.get(k)}, with {@code log} what the placements before it leave in each cell. */
    static WrittenDigits before(int[] log, int[] solution, List<Placement> placements, int k) {
        int[] sure = log.clone();
        int[] maybe = Arrays.stream(log).map(digit -> 1 << digit).toArray();
        int marker = k - 1;
        while (marker >= 0 && !placements.get(marker).isResumed()) marker--;
        if (marker < 0) return new WrittenDigits(sure, maybe);
        boolean[] since = new boolean[log.length];
        for (Placement p : placements.subList(marker + 1, k)) since[p.cell()] = true;
        // The next thing the log has in each cell (-1 for nothing): a digit shows the right one
        // wasn't there yet, as that can't be written over; an erase shows some digit was.
        int[] next = new int[log.length];
        Arrays.fill(next, -1);
        for (Placement p : placements.subList(k, placements.size()).reversed()) if (!p.isResumed()) next[p.cell()] = p.digit();
        for (int cell = 0; cell < log.length; cell++) {
            if (since[cell] || log[cell] == solution[cell]) continue;
            sure[cell] = PidokuRules.EMPTY;
            if (next[cell] < 0) maybe[cell] |= 1 << solution[cell];
            else if (next[cell] == PidokuRules.EMPTY) maybe[cell] = -1;
        }
        return new WrittenDigits(sure, maybe);
    }

    /** The first of the cell's row, column and box certain to hold every copy of {@code digit} already: writing it is a slip. Null if none is. */
    Unit clash(PidokuRules rules, int cell, int digit) {
        return fullUnit(rules, cell, digit, other -> sure[other] == digit);
    }

    /** Nothing that may be on the board rules {@code digit} out of the cell. */
    boolean allows(PidokuRules rules, int cell, int digit) {
        return fullUnit(rules, cell, digit, other -> (maybe[other] & (1 << digit)) != 0) == null;
    }

    /** The first of the cell's units where as many other cells as the digit has copies hold it. */
    private static Unit fullUnit(PidokuRules rules, int cell, int digit, IntPredicate holds) {
        int size = rules.getSize();
        for (Unit unit : Unit.unitsOf(BoardPosition.ofIndex(cell, size), rules)) {
            int held = 0;
            for (int i = 0; i < size; i++) {
                int other = unit.rowOf(i, rules) * size + unit.colOf(i, rules);
                if (other != cell && holds.test(other)) held++;
            }
            if (held >= rules.getDigitFrequency(digit)) return unit;
        }
        return null;
    }
}
