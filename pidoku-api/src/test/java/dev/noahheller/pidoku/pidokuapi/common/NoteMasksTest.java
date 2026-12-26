package dev.noahheller.pidoku.pidokuapi.common;

import dev.noahheller.pidokuengine.PidokuRules;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class NoteMasksTest {

    @Test
    void storesOneMaskPerCell() {
        int[] notes = {0, 1 << 3 | 1 << 9, 1 << 1};
        assertThat(NoteMasks.encode(notes)).isEqualTo("0,520,2");
        assertThat(NoteMasks.decode("0,520,2")).containsExactly(notes);
    }

    @Test
    void aNineByNineBoardHasNoSevensOrEights() {
        assertThat(NoteMasks.allDigits(new PidokuRules(9)))
                .isEqualTo(1 << 1 | 1 << 2 | 1 << 3 | 1 << 4 | 1 << 5 | 1 << 6 | 1 << 9);
    }
}
