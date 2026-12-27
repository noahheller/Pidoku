package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.RaceDeadlines;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** A race ends {@link PartyService#TIME_LIMIT} after the party's start. */
@Component
class PartyRaceDeadlines implements RaceDeadlines {

    private final PartyRepository parties;

    PartyRaceDeadlines(PartyRepository parties) {
        this.parties = parties;
    }

    @Override
    public Instant endOf(long partyId) {
        return parties.findById(partyId).orElseThrow().timeLimitAt();
    }
}
