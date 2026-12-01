package dev.noahheller.pidokuengine.research;

import dev.noahheller.pidokuengine.strategy.ChainStrategy;
import dev.noahheller.pidokuengine.strategy.CountingFishStrategy;
import dev.noahheller.pidokuengine.strategy.Strategy;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.strategy.TwinSqueezeStrategy;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The strategies being tried out, with provisional costs that only set the order they're looked
 * for in (cheapest first). None of them is in {@link StrategyEnum}, so the game's solver,
 * generator and scores don't see them.
 */
final class CandidateStrategies {

    private CandidateStrategies() {
    }

    /**
     * A strategy the experiment's solver can use.
     *
     * @param base the registered strategy this is, or null for a candidate
     */
    record Entry(String name, double cost, boolean placesDigits, Strategy strategy, StrategyEnum base) {
        boolean candidate() {
            return base == null;
        }
    }

    static List<Entry> base() {
        List<Entry> entries = new ArrayList<>();
        for (StrategyEnum s : StrategyEnum.values()) {
            entries.add(new Entry(s.name(), s.getCost(), s.placesDigits(), s.getStrategy(), s));
        }
        return entries;
    }

    static List<Entry> candidates() {
        // TWIN_SPLIT was promoted to StrategyEnum (Easy tier), so it's in base() now.
        return List.of(
                new Entry("TWIN_SQUEEZE", 7, false, new TwinSqueezeStrategy(), null),
                new Entry("X_CHAIN_SHORT", 16, false, new ChainStrategy(ChainStrategy.Kind.X_CHAIN, 3, 3), null),
                new Entry("TWIN_X_WING", 17, false,
                        new CountingFishStrategy(2, 2, CountingFishStrategy.Shape.LINES, CountingFishStrategy.Digits.DOUBLED), null),
                new Entry("XY_WING", 20, false, new ChainStrategy(ChainStrategy.Kind.XY_CHAIN, 5, 5), null),
                new Entry("BOX_LINE_FISH", 21, false,
                        new CountingFishStrategy(2, 3, CountingFishStrategy.Shape.BOX_LINE, CountingFishStrategy.Digits.ALL), null),
                new Entry("SWORDFISH", 24, false,
                        new CountingFishStrategy(3, 3, CountingFishStrategy.Shape.LINES, CountingFishStrategy.Digits.ALL), null),
                new Entry("X_CHAIN_LONG", 31, false, new ChainStrategy(ChainStrategy.Kind.X_CHAIN, 5, 7), null),
                new Entry("XY_CHAIN", 33, false, new ChainStrategy(ChainStrategy.Kind.XY_CHAIN, 7, 11), null),
                new Entry("AIC", 40, false, new ChainStrategy(ChainStrategy.Kind.AIC, 3, 9), null));
    }

    /** The registered strategies and every candidate, cheapest first (ties keep that order). */
    static List<Entry> all() {
        return without(null);
    }

    /** Like {@link #all()} without the candidate named {@code left}. */
    static List<Entry> without(String left) {
        List<Entry> entries = new ArrayList<>(base());
        for (Entry e : candidates()) if (!e.name().equals(left)) entries.add(e);
        entries.sort(Comparator.comparingDouble(Entry::cost));
        return entries;
    }
}
