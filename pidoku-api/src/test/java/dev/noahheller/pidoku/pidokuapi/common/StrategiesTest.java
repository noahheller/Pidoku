package dev.noahheller.pidoku.pidokuapi.common;

import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class StrategiesTest {

    @Test
    void findsATechniqueByItsName() {
        assertThat(Strategies.find("NAKED_PAIR")).contains(StrategyEnum.NAKED_PAIR);
    }

    @Test
    void findsNothingForANameTheEngineDoesntHave() {
        assertThat(Strategies.find("RENAMED_LONG_AGO")).isEmpty();
        assertThat(Strategies.find("naked_pair")).isEmpty();
        assertThat(Strategies.find("")).isEmpty();
        assertThat(Strategies.find(null)).isEmpty();
    }
}
