package dev.noahheller.pidoku.pidokuapi.party;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import dev.noahheller.pidoku.pidokuapi.web.ApiIds;

/** How a party plays its puzzles. Stored by name (V24), shown by {@link #id()}. */
public enum PartyMode {
    /** Each player solves the puzzles on their own; the fastest total wins. */
    RACE,
    /** Everyone fills the same shared boards together (V25). */
    COOP;

    @JsonValue
    public String id() {
        return ApiIds.of(this);
    }

    /** @throws PartyExceptions.InvalidPartyException naming the valid ids, if {@code id} isn't one */
    @JsonCreator
    public static PartyMode fromId(String id) {
        return ApiIds.parse(PartyMode.class, id, "party mode", PartyExceptions.InvalidPartyException::new);
    }
}
