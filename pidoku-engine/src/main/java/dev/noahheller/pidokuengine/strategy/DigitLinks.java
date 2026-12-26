package dev.noahheller.pidokuengine.strategy;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.searching.UnitType;

import java.util.ArrayList;
import java.util.List;

/**
 * Links between cells for one digit, the building blocks of chains and wings, worked out for
 * Pidoku's doubled digits.
 *
 * <p>Classic Sudoku techniques assume two cells in one unit can't both hold a digit. That isn't
 * true for 1 and 5: a row holds two of each, so two cells in a row can both be 5. What matters is
 * how many copies the unit still needs:
 * <ul>
 *   <li><b>Weak link</b> (a and b can't both be d): they share a unit that needs exactly one more
 *       d. For digits π has once that's any shared unit ("they see each other"); for 1 and 5 only a
 *       unit that already has one of its two copies.</li>
 *   <li><b>Strong link</b> (at least one of a and b is d): both are in a unit with exactly one spot
 *       for d more than the copies it still needs. With one copy needed that's the classic
 *       conjugate pair (exactly one of two). With two copies needed and three spots, any two of
 *       the three hold at least one d: a <i>twin link</i>, strong but not exclusive (both can be d).</li>
 * </ul>
 */
public final class DigitLinks {

    private DigitLinks() {
    }

    /** A strong link for {@code digit} in {@code unit}; {@code twin} when the unit needs two more copies. */
    public record StrongLink(BoardPosition a, BoardPosition b, int digit, Unit unit, boolean twin) {
    }

    /**
     * True if a and b can't both hold {@code digit}: they're different cells sharing a row, column or
     * box that needs exactly one more copy. Doesn't check that either cell can hold the digit.
     */
    public static boolean weak(SolverSearchState state, int digit, BoardPosition a, BoardPosition b) {
        return weak(state, digit, a.getRow(), a.getCol(), b.getRow(), b.getCol());
    }

    public static boolean weak(SolverSearchState state, int digit, int r1, int c1, int r2, int c2) {
        if (r1 == r2 && c1 == c2) return false;
        PidokuRules rules = state.getRules();
        int frequency = rules.getDigitFrequency(digit);
        if (r1 == r2 && frequency - state.getRowDigitCount(r1, digit) == 1) return true;
        if (c1 == c2 && frequency - state.getColDigitCount(c1, digit) == 1) return true;
        int box = rules.boxIndex(r1, c1);
        return box == rules.boxIndex(r2, c2) && frequency - state.getBoxDigitCount(box, digit) == 1;
    }

    /**
     * Every strong link for {@code digit}, unit by unit (rows, columns, boxes). A unit with three
     * spots for two copies gives three twin links, one per pair. The same pair can appear once per
     * unit it's linked in.
     */
    public static List<StrongLink> strongLinks(SolverSearchState state, int digit) {
        PidokuRules rules = state.getRules();
        List<StrongLink> links = new ArrayList<>();
        for (UnitType type : UnitType.values()) {
            for (Unit unit : Unit.all(type, rules)) {
                int remaining = SearchUtils.remaining(state, unit, digit);
                if (remaining <= 0) continue;
                List<BoardPosition> spots = SearchUtils.candidateCells(state, unit, digit);
                // One spot fewer is a hidden single (every spot is the digit); more leaves room for two misses.
                if (spots.size() != remaining + 1) continue;
                for (int i = 0; i < spots.size(); i++) {
                    for (int j = i + 1; j < spots.size(); j++) {
                        links.add(new StrongLink(spots.get(i), spots.get(j), digit, unit, remaining >= 2));
                    }
                }
            }
        }
        return links;
    }

    /** True if no two of {@code cells} could both hold {@code digit} (no pair without a weak link). */
    public static boolean noFreePair(SolverSearchState state, int digit, List<BoardPosition> cells) {
        for (int i = 0; i < cells.size(); i++) {
            for (int j = i + 1; j < cells.size(); j++) {
                if (!weak(state, digit, cells.get(i), cells.get(j))) return false;
            }
        }
        return true;
    }
}
