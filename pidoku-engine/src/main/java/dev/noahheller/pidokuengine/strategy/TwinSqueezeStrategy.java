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
 * Twin squeeze, a technique only Pidoku has. A unit still needs both copies of a doubled digit (1 or
 * 5) and has three or more spots for them. A cell X can't be the digit if that would leave the unit
 * unable to fit its copies:
 * <ul>
 *   <li>X outside the unit: putting the digit in X rules it out of every spot X shares a
 *       one-copy-left row, column or box with. If no two of the spots left could both hold it, the
 *       unit can't get its two copies.</li>
 *   <li>X one of the unit's spots: the unit then needs one more copy, in a spot X doesn't block.
 *       If X blocks all of them, X isn't the digit.</li>
 * </ul>
 *
 * <p>The usual case: a box needs two 5s in cells a, b and c. X is in a row with a and b, and that
 * row already has one 5. A 5 in X would leave only c for the box's two 5s.
 *
 * <p>Not in {@link StrategyEnum}, so the game never uses it: only the strategy experiment
 * ({@code ./gradlew :pidoku-engine:strategyExperiment}) does.
 */
public class TwinSqueezeStrategy implements Strategy {

    @Override
    public List<Move> findAll(SolverSearchState state) {
        PidokuRules rules = state.getRules();
        int size = state.getSize();
        List<Move> moves = new ArrayList<>();
        for (UnitType type : UnitType.values()) {
            for (Unit unit : Unit.all(type, rules)) {
                for (int digit : rules.getUniqueDigits()) {
                    if (rules.getDigitFrequency(digit) < 2) continue;
                    if (SearchUtils.remaining(state, unit, digit) != 2) continue;
                    List<BoardPosition> spots = SearchUtils.candidateCells(state, unit, digit);
                    if (spots.size() < 3) continue;

                    List<Move.Candidate> eliminations = new ArrayList<>();
                    for (int row = 0; row < size; row++) {
                        for (int col = 0; col < size; col++) {
                            if (!SearchUtils.isCandidate(state, row, col, digit)) continue;
                            BoardPosition x = new BoardPosition(row, col);
                            if (squeezed(state, digit, x, spots, unit.contains(x, rules))) {
                                eliminations.add(new Move.Candidate(x, digit));
                            }
                        }
                    }
                    Move move = Move.eliminating(eliminations);
                    if (move != null) moves.add(move.because(List.of(unit), spots, List.of(digit)));
                }
            }
        }
        return moves;
    }

    /** True if the digit in {@code x} would leave the unit unable to fit the copies it needs. */
    private static boolean squeezed(SolverSearchState state, int digit, BoardPosition x, List<BoardPosition> spots,
                                    boolean inUnit) {
        List<BoardPosition> left = new ArrayList<>();
        for (BoardPosition spot : spots) {
            if (spot.equals(x)) continue;
            if (!DigitLinks.weak(state, digit, x, spot)) left.add(spot);
        }
        if (inUnit) return left.isEmpty();
        return left.size() < 2 || DigitLinks.noFreePair(state, digit, left);
    }
}
