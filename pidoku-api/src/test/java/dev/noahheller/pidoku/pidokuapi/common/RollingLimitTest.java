package dev.noahheller.pidoku.pidokuapi.common;

import dev.noahheller.pidoku.pidokuapi.common.RollingLimit.Remaining;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RollingLimitTest {

    private static final Instant NOON = Instant.parse("2026-12-26T12:00:00Z");

    private final RollingLimit limit = new RollingLimit(3, Duration.ofHours(24));

    @Test
    void aUseStopsCountingOnceTheWindowHasPassed() {
        assertThat(limit.since(NOON)).isEqualTo(Instant.parse("2026-12-25T12:00:00Z"));
    }

    @Test
    void countsDownWhileThereAreUsesLeft() {
        assertThat(limit.remaining(List.of())).isEqualTo(new Remaining(3, null));
        assertThat(limit.remaining(List.of(NOON, NOON))).isEqualTo(new Remaining(1, null));
    }

    @Test
    void theNextFreesUpWhenTheOldestLeavesTheWindow() {
        Remaining remaining = limit.remaining(List.of(NOON, NOON.plusSeconds(60), NOON.plusSeconds(120)));
        assertThat(remaining).isEqualTo(new Remaining(0, NOON.plus(Duration.ofHours(24))));
    }

    /** As when a supporter's badge ends: only once two of these five have gone is there room for a third. */
    @Test
    void waitsForEnoughToLeaveWhenOverTheLimit() {
        List<Instant> five = List.of(NOON, NOON.plusSeconds(1), NOON.plusSeconds(2), NOON.plusSeconds(3), NOON.plusSeconds(4));
        assertThat(limit.remaining(five)).isEqualTo(new Remaining(0, NOON.plusSeconds(2).plus(Duration.ofHours(24))));
    }

    @Test
    void onlyALimitCanRunOut() {
        assertThat(new Remaining(0, NOON).none()).isTrue();
        assertThat(new Remaining(1, null).none()).isFalse();
        assertThat(Remaining.UNLIMITED.none()).isFalse();
    }
}
