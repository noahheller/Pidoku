package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.Penalties;
import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopBoardRow;
import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopMovesRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Who did what in a co-op party, and how long the team took. */
final class CoopStandings {

    /**
     * Most digits placed first, those who left last. In a lobby everyone ties, which keeps them in the
     * order they joined.
     */
    private static final Comparator<Standing> BEST_FIRST = Comparator
            .comparing((Standing s) -> s.member().left())
            .thenComparing(Standing::placed, Comparator.reverseOrder());

    private CoopStandings() {
    }

    /** @param moves of the members who have placed any digit */
    static List<Standing> of(List<MemberRow> members, List<CoopMovesRow> moves) {
        Map<Long, CoopMovesRow> byPlayer = moves.stream().collect(Collectors.toMap(CoopMovesRow::playerId, Function.identity()));
        return members.stream()
                .map(m -> standing(m, byPlayer.getOrDefault(m.playerId(), new CoopMovesRow(m.playerId(), 0, 0))))
                .sorted(BEST_FIRST)
                .toList();
    }

    private static Standing standing(MemberRow member, CoopMovesRow moves) {
        return Standing.coop(member, moves.placed(), moves.mistakes(), Penalties.mistakes(moves.mistakes()));
    }

    /**
     * The team's time: from the start to the last board filled, plus every member's penalties for
     * their mistakes.
     *
     * @return null if they didn't fill every board
     */
    static Long teamMs(Party party, List<CoopBoardRow> boards, List<Standing> standings) {
        if (boards.stream().anyMatch(b -> b.completedAt() == null)) {
            return null;
        }
        Instant last = boards.stream().map(CoopBoardRow::completedAt).max(Comparator.naturalOrder()).orElseThrow();
        return Duration.between(party.startsAt(), last).toMillis() + standings.stream().mapToLong(Standing::penaltyMs).sum();
    }

    /** The board being played: the first one not filled yet, or the last once all are. */
    static CoopBoardRow openBoard(List<CoopBoardRow> boards) {
        return boards.stream().filter(b -> b.completedAt() == null).findFirst().orElseGet(boards::getLast);
    }
}
