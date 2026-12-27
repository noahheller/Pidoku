package dev.noahheller.pidoku.pidokuapi.party;

import java.time.Instant;

/**
 * A party's row.
 *
 * @param hostId    null once the host has deleted their account
 * @param startsAt  when its boards are shown; null until the host starts it
 * @param rematchId the party that followed it, if any
 */
record Party(long id, String code, PartyMode mode, Long hostId, PartyStatus status, Instant createdAt,
             Instant startsAt, Instant finishedAt, Long rematchId, boolean sharedNotes) {

    boolean isHost(long playerId) {
        return hostId != null && hostId == playerId;
    }

    /** Whether its boards are showing: the host has started it and the countdown is over. */
    boolean started(Instant now) {
        return startsAt != null && !now.isBefore(startsAt);
    }

    /** When its lobby closes, if the host hasn't started it by then. */
    Instant lobbyExpiresAt() {
        return createdAt.plus(PartyService.LOBBY_TTL);
    }

    /** When its time runs out, for a party that has a start. */
    Instant timeLimitAt() {
        return startsAt.plus(PartyService.TIME_LIMIT);
    }
}
