package dev.noahheller.pidoku.pidokuapi.common;

import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.Optional;

/** Techniques by name, as they're stored and sent. */
public final class Strategies {

    private Strategies() {
    }

    /**
     * The technique with this {@link StrategyEnum} name. Empty for null and for one the engine
     * doesn't have, which a stored name can become when a technique is renamed or removed.
     */
    public static Optional<StrategyEnum> find(String name) {
        if (name == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(StrategyEnum.valueOf(name));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
