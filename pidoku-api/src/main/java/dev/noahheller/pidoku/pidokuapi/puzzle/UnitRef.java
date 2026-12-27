package dev.noahheller.pidoku.pidokuapi.puzzle;

import dev.noahheller.pidoku.pidokuapi.web.ApiIds;
import dev.noahheller.pidokuengine.searching.Unit;

/**
 * A row, column or box, as the frontend receives it.
 *
 * @param type {@code row}, {@code column} or {@code box}
 */
public record UnitRef(String type, int index) {

    public static UnitRef of(Unit unit) {
        return new UnitRef(ApiIds.of(unit.type()), unit.index());
    }
}
