package dev.noahheller.pidokuengine.strategy;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.searching.UnitType;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Fish by counting copies, which works the same for digits π has once and for the doubled 1 and 5.
 *
 * <p>Take some base units of one type (say rows) and every unit of another type (say columns) that
 * holds one of the bases' spots for a digit. Every copy the bases still need lands in a cover unit.
 * If the bases need as many copies as the covers can still take, the covers' copies all land in the
 * bases, so the digit comes out of every other cell of the covers.
 *
 * <p>With rows and columns and digits π has once, two bases is the X-Wing (left to
 * {@link XWingStrategy}) and three a Swordfish. With 1 or 5, two rows that still need four 5s
 * between them, which can only go in two columns that need two each, is a <i>twin X-Wing</i>. Boxes
 * and lines mix too: two boxes in a band whose spots for a digit sit in the same two rows clear it
 * from those rows in the band's third box.
 *
 * <p>Not in {@link StrategyEnum}, so the game never uses it: only the strategy experiment
 * ({@code ./gradlew :pidoku-engine:strategyExperiment}) does.
 */
public class CountingFishStrategy implements Strategy {

    /** Which unit types are bases and covers. */
    public enum Shape {
        /** Rows over columns and columns over rows. */
        LINES,
        /** Boxes over rows or columns, and rows or columns over boxes. */
        BOX_LINE
    }

    /** Which digits to fish for. */
    public enum Digits {
        ALL,
        /** Only 1 and 5 (π has them twice). */
        DOUBLED
    }

    private final int minSize;
    private final int maxSize;
    private final Shape shape;
    private final Digits digits;

    public CountingFishStrategy(int minSize, int maxSize, Shape shape, Digits digits) {
        if (minSize < 2 || maxSize < minSize) throw new IllegalArgumentException("sizes " + minSize + ".." + maxSize);
        this.minSize = minSize;
        this.maxSize = maxSize;
        this.shape = shape;
        this.digits = digits;
    }

    @Override
    public List<Move> findAll(SolverSearchState state) {
        PidokuRules rules = state.getRules();
        Map<Set<Move.Candidate>, Move> moves = new LinkedHashMap<>();
        UnitType[][] pairs = shape == Shape.LINES
                ? new UnitType[][]{{UnitType.ROW, UnitType.COLUMN}, {UnitType.COLUMN, UnitType.ROW}}
                : new UnitType[][]{{UnitType.BOX, UnitType.ROW}, {UnitType.BOX, UnitType.COLUMN},
                {UnitType.ROW, UnitType.BOX}, {UnitType.COLUMN, UnitType.BOX}};
        for (int digit : rules.getUniqueDigits()) {
            int frequency = rules.getDigitFrequency(digit);
            if (digits == Digits.DOUBLED && frequency < 2) continue;
            for (UnitType[] pair : pairs) {
                List<Unit> bases = new ArrayList<>();
                for (Unit unit : Unit.all(pair[0], rules)) {
                    if (SearchUtils.remaining(state, unit, digit) > 0) bases.add(unit);
                }
                for (int size = minSize; size <= maxSize; size++) {
                    // Two rows (or columns) of a digit π has once is the plain X-Wing.
                    if (shape == Shape.LINES && size == 2 && frequency == 1) continue;
                    search(state, digit, pair[1], bases, size, 0, new ArrayList<>(), moves);
                }
            }
        }
        return new ArrayList<>(moves.values());
    }

    private void search(SolverSearchState state, int digit, UnitType coverType, List<Unit> bases, int size, int start,
                        List<Unit> chosen, Map<Set<Move.Candidate>, Move> moves) {
        if (chosen.size() == size) {
            evaluate(state, digit, coverType, chosen, moves);
            return;
        }
        for (int i = start; i < bases.size(); i++) {
            chosen.add(bases.get(i));
            search(state, digit, coverType, bases, size, i + 1, chosen, moves);
            chosen.removeLast();
        }
    }

    private static void evaluate(SolverSearchState state, int digit, UnitType coverType, List<Unit> bases,
                                 Map<Set<Move.Candidate>, Move> moves) {
        PidokuRules rules = state.getRules();
        List<BoardPosition> spots = new ArrayList<>();
        int needed = 0;
        for (Unit base : bases) {
            needed += SearchUtils.remaining(state, base, digit);
            spots.addAll(SearchUtils.candidateCells(state, base, digit));
        }
        Set<Unit> covers = new LinkedHashSet<>();
        for (BoardPosition spot : spots) covers.add(coverUnit(coverType, spot, rules));
        int room = 0;
        for (Unit cover : covers) room += SearchUtils.remaining(state, cover, digit);
        if (room != needed) return;

        List<Move.Candidate> eliminations = new ArrayList<>();
        for (Unit cover : covers) {
            for (BoardPosition cell : SearchUtils.candidateCells(state, cover, digit)) {
                boolean inBase = false;
                for (Unit base : bases) {
                    if (base.contains(cell, rules)) {
                        inBase = true;
                        break;
                    }
                }
                if (!inBase) eliminations.add(new Move.Candidate(cell, digit));
            }
        }
        Move move = Move.eliminating(eliminations);
        if (move == null) return;
        Set<Move.Candidate> key = new LinkedHashSet<>(move.getEliminations());
        if (moves.containsKey(key)) return;
        List<Unit> units = new ArrayList<>(bases);
        units.addAll(covers);
        moves.put(key, move.because(units, spots, List.of(digit)));
    }

    private static Unit coverUnit(UnitType type, BoardPosition cell, PidokuRules rules) {
        return switch (type) {
            case ROW -> Unit.row(cell.getRow());
            case COLUMN -> Unit.column(cell.getCol());
            case BOX -> Unit.box(rules.boxIndex(cell.getRow(), cell.getCol()));
        };
    }
}
