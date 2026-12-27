package dev.noahheller.pidoku.pidokuapi.attempt;

import java.time.Instant;

/** When party races run out of time, which the attempts made in them have to know. The parties themselves implement it. */
public interface RaceDeadlines {

    /** The moment after which an attempt in the party's race can't be completed. */
    Instant endOf(long partyId);
}
