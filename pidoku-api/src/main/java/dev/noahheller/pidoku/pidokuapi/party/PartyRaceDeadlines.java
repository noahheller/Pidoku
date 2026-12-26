package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.RaceDeadlines;
import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** A race ends {@link PartyService#TIME_LIMIT} after the party's start. */
@Component
class PartyRaceDeadlines implements RaceDeadlines {

    private final JdbcClient jdbc;

    PartyRaceDeadlines(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Instant endOf(long partyId) {
        return jdbc.sql("SELECT starts_at FROM parties WHERE id = :id")
                .param("id", partyId)
                .query(SqlTimes::onlyInstant)
                .single()
                .plus(PartyService.TIME_LIMIT);
    }
}
