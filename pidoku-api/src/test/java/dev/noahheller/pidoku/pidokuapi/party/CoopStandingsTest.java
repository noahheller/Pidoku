package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopBoardRow;
import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopMovesRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.player.ProfileVisibility;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

class CoopStandingsTest {

    private static final Instant START = Instant.parse("2026-12-26T12:00:00Z");
    private static final Party PARTY = new Party(1, "PARTY234", PartyMode.COOP, 1L, PartyStatus.RUNNING,
            START.minusSeconds(60), START, null, null, false);

    private static MemberRow member(long id, Instant leftAt) {
        return new MemberRow(id, "p" + id, ProfileVisibility.FRIENDS, false, leftAt, null, null, null);
    }

    private static CoopBoardRow board(int position, Instant completedAt) {
        return new CoopBoardRow(position, completedAt == null ? "300" : "314", 1, completedAt, null, 0);
    }

    @Test
    void mostDigitsPlacedComeFirstAndThoseWhoLeftLast() {
        List<Standing> standings = CoopStandings.of(
                List.of(member(1, null), member(2, START.plusSeconds(60)), member(3, null)),
                List.of(new CoopMovesRow(2, 9, 0), new CoopMovesRow(3, 4, 2)));

        assertThat(standings).extracting(s -> s.member().playerId(), Standing::placed, Standing::mistakes, Standing::penaltyMs)
                .containsExactly(tuple(3L, 4, 2, 48_000L), tuple(1L, 0, 0, 0L), tuple(2L, 9, 0, 0L));
    }

    @Test
    void theTeamsTimeRunsToTheLastBoardPlusEveryonesPenalties() {
        List<Standing> standings = CoopStandings.of(List.of(member(1, null), member(2, null)),
                List.of(new CoopMovesRow(1, 5, 1), new CoopMovesRow(2, 5, 2)));

        List<CoopBoardRow> filled = List.of(board(1, START.plusSeconds(100)), board(2, START.plusSeconds(250)));
        assertThat(CoopStandings.teamMs(PARTY, filled, standings)).isEqualTo(250_000 + 12_000 + 48_000);

        List<CoopBoardRow> ranOutOfTime = List.of(board(1, START.plusSeconds(100)), board(2, null));
        assertThat(CoopStandings.teamMs(PARTY, ranOutOfTime, standings)).isNull();
    }

    @Test
    void theOpenBoardIsTheFirstUnfilledOrTheLastOnceAllAre() {
        CoopBoardRow first = board(1, START.plusSeconds(100));
        CoopBoardRow second = board(2, null);
        CoopBoardRow secondFilled = board(2, START.plusSeconds(250));

        assertThat(CoopStandings.openBoard(List.of(board(1, null), second)).position()).isEqualTo(1);
        assertThat(CoopStandings.openBoard(List.of(first, second))).isEqualTo(second);
        assertThat(CoopStandings.openBoard(List.of(first, secondFilled))).isEqualTo(secondFilled);
    }
}
