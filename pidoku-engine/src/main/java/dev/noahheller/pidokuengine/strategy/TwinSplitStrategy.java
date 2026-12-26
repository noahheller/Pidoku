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
 * Twin split, a technique only Pidoku has. A unit still needs both copies of a doubled digit (1 or
 * 5) and has three or more spots for them. If, without one spot X, no two of the others could both
 * hold the digit (every pair shares a row, column or box that already has one copy), the unit
 * can't fit two copies without X: X is the digit.
 *
 * <p>The usual case: a row needs two 5s in cells a, b and c, but a and b share a box that already
 * has a 5, so they can't both be 5. One 5 goes in a or b, and the other must be c.
 */
public class TwinSplitStrategy implements Strategy {

    @Override
    public List<Move> findAll(SolverSearchState state) {
        PidokuRules rules = state.getRules();
        List<Move> moves = new ArrayList<>();
        for (UnitType type : UnitType.values()) {
            for (Unit unit : Unit.all(type, rules)) {
                for (int digit : rules.getUniqueDigits()) {
                    if (rules.getDigitFrequency(digit) < 2) continue;
                    if (SearchUtils.remaining(state, unit, digit) != 2) continue;
                    List<BoardPosition> spots = SearchUtils.candidateCells(state, unit, digit);
                    if (spots.size() < 3) continue;
                    for (BoardPosition spot : spots) {
                        List<BoardPosition> others = new ArrayList<>(spots);
                        others.remove(spot);
                        if (DigitLinks.noFreePair(state, digit, others)) {
                            moves.add(Move.placement(spot, digit).because(List.of(unit), spots, List.of(digit)));
                        }
                    }
                }
            }
        }
        return moves;
    }
}
