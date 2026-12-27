package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Split;

import java.time.Instant;
import java.util.List;

/**
 * How a member is doing: what {@link PartyResponses.Member} shows of them whoever is looking (its
 * fields are described there). {@link RaceStandings} and {@link CoopStandings} work it out.
 */
record Standing(MemberRow member, int solved, Integer filledPercent, boolean away, Integer rank, Instant finishedAt,
                Long totalMs, long penaltyMs, int mistakes, int hintsUsed, List<Split> splits, Integer placed) {

    /** In a co-op party, which has no puzzles, times or ranks of a player's own. */
    static Standing coop(MemberRow member, int placed, int mistakes, long penaltyMs) {
        return new Standing(member, 0, null, false, null, null, null, penaltyMs, mistakes, 0, List.of(), placed);
    }

    Standing withRank(int rank) {
        return new Standing(member, solved, filledPercent, away, rank, finishedAt, totalMs, penaltyMs, mistakes,
                hintsUsed, splits, placed);
    }
}
