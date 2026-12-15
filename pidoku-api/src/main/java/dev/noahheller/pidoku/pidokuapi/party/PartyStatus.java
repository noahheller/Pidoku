package dev.noahheller.pidoku.pidokuapi.party;

import com.fasterxml.jackson.annotation.JsonValue;
import dev.noahheller.pidoku.pidokuapi.web.ApiIds;

/** Where a party is in its life. Stored by name (V24), shown by {@link #id()}. */
public enum PartyStatus {
    /** Open for players to join, until the host starts it or it expires. */
    LOBBY,
    /** Started: counting down to its start, or being played. */
    RUNNING,
    /** Everyone still in it has finished, or time ran out. */
    FINISHED,
    /** Closed before it started: the host left, opened another, or no one started it in time. */
    CANCELLED;

    @JsonValue
    public String id() {
        return ApiIds.of(this);
    }
}
