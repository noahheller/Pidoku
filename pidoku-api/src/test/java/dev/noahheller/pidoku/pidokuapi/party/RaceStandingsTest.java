package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.RaceAttemptRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Split;
import dev.noahheller.pidoku.pidokuapi.player.ProfileVisibility;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/** The rules of a race's standings, on two puzzles of 50 empty cells each. */
class RaceStandingsTest {

    private static final Instant START = Instant.parse("2026-12-26T12:00:00Z");
    private static final Instant NOW = START.plus(Duration.ofMinutes(10));
    private static final long ANA = 1;
    private static final long BOB = 2;
    private static final long CAROL = 3;
    private static final List<PartyPuzzleRow> PUZZLES = List.of(
            new PartyPuzzleRow(1, Difficulty.EASY, 101L, "AAAA2222", 50),
            new PartyPuzzleRow(2, Difficulty.HARD, 102L, "BBBB3333", 50));

    private static Party party(PartyStatus status) {
        boolean started = status == PartyStatus.RUNNING || status == PartyStatus.FINISHED;
        return new Party(1, "PARTY234", PartyMode.RACE, ANA, status, START.minusSeconds(60),
                started ? START : null, status == PartyStatus.FINISHED ? NOW : null, null, false);
    }

    /** A member whose game reported just now, that many cells into a puzzle. */
    private static MemberRow reporting(long id, int position, int filled) {
        return new MemberRow(id, "p" + id, ProfileVisibility.FRIENDS, false, null, position, filled, NOW);
    }

    private static MemberRow lastSeen(long id, Instant progressAt) {
        return new MemberRow(id, "p" + id, ProfileVisibility.FRIENDS, false, null, 1, 0, progressAt);
    }

    private static MemberRow left(long id) {
        return new MemberRow(id, "p" + id, ProfileVisibility.FRIENDS, false, NOW, 1, 0, NOW);
    }

    private static RaceAttemptRow solve(long player, int position, int seconds, int penaltySeconds) {
        return new RaceAttemptRow(player, position, START.plusSeconds(position * 100L + seconds), seconds * 1000L,
                penaltySeconds * 1000L, 1, 0);
    }

    private static List<Standing> running(List<MemberRow> members, RaceAttemptRow... attempts) {
        return RaceStandings.of(party(PartyStatus.RUNNING), PUZZLES, members, List.of(attempts), NOW);
    }

    private static Standing onlyOne(MemberRow member, RaceAttemptRow... attempts) {
        return running(List.of(member), attempts).getFirst();
    }

    @Test
    void finishersRankByTimePlusPenalties() {
        List<Standing> standings = running(List.of(reporting(ANA, 2, 50), reporting(BOB, 2, 50)),
                solve(ANA, 1, 60, 48), solve(BOB, 1, 90, 0), solve(ANA, 2, 60, 0), solve(BOB, 2, 60, 0));

        assertThat(standings).extracting(s -> s.member().playerId(), Standing::rank, Standing::totalMs)
                .containsExactly(tuple(BOB, 1, 150_000L), tuple(ANA, 2, 168_000L));
        assertThat(standings.getLast().penaltyMs()).isEqualTo(48_000);
        assertThat(standings.getLast().splits()).containsExactly(new Split(1, 60_000, 48_000), new Split(2, 60_000, 0));
        assertThat(standings.getLast().finishedAt()).isEqualTo(START.plusSeconds(260));
    }

    @Test
    void equalTimesShareARankAndTheNextIsSkipped() {
        List<Standing> standings = running(List.of(reporting(ANA, 2, 50), reporting(BOB, 2, 50), reporting(CAROL, 2, 50)),
                solve(ANA, 1, 70, 0), solve(ANA, 2, 60, 0), solve(BOB, 1, 60, 0), solve(BOB, 2, 60, 0),
                solve(CAROL, 1, 50, 10), solve(CAROL, 2, 60, 0));

        assertThat(standings).extracting(s -> s.member().playerId(), Standing::rank)
                .containsExactly(tuple(BOB, 1), tuple(CAROL, 1), tuple(ANA, 3));
    }

    @Test
    void thoseStillGoingFollowByPuzzlesSolvedThenByHowFullTheirBoardIs() {
        List<Standing> standings = running(List.of(reporting(ANA, 1, 10), reporting(BOB, 1, 40), reporting(CAROL, 2, 5)),
                solve(CAROL, 1, 60, 0));

        assertThat(standings).extracting(s -> s.member().playerId(), Standing::solved, Standing::filledPercent, Standing::rank)
                .containsExactly(tuple(CAROL, 1, 10, null), tuple(BOB, 0, 80, null), tuple(ANA, 0, 20, null));
    }

    @Test
    void whoeverLeavesIsLastAndUnrankedEvenAfterFinishing() {
        List<Standing> standings = running(List.of(left(ANA), reporting(BOB, 1, 0)),
                solve(ANA, 1, 10, 0), solve(ANA, 2, 10, 0));

        assertThat(standings).extracting(s -> s.member().playerId(), Standing::rank)
                .containsExactly(tuple(BOB, null), tuple(ANA, null));
    }

    @Test
    void progressReportedFromThePuzzleBeforeDoesntCountOnTheNext() {
        assertThat(onlyOne(reporting(ANA, 1, 50), solve(ANA, 1, 60, 0)).filledPercent()).isZero();
        assertThat(onlyOne(reporting(ANA, 2, 25), solve(ANA, 1, 60, 0)).filledPercent()).isEqualTo(50);
        // A report can claim more than the puzzle has.
        assertThat(onlyOne(reporting(ANA, 1, 81)).filledPercent()).isEqualTo(100);
    }

    @Test
    void hintsCountAtOnceButMistakesOnlyOnceThePuzzleIsSolved() {
        Standing standing = onlyOne(reporting(ANA, 2, 0), solve(ANA, 1, 60, 0), new RaceAttemptRow(ANA, 2, null, 0, 10_000, 3, 1));

        assertThat(standing.mistakes()).isEqualTo(1);
        assertThat(standing.hintsUsed()).isEqualTo(1);
        assertThat(standing.penaltyMs()).isZero();
        assertThat(standing.totalMs()).isNull();
    }

    @Test
    void aRacerWhoGoesQuietIsAwayUntilTheyFinishOrLeave() {
        Instant justNow = NOW.minus(RaceStandings.AWAY_AFTER);

        assertThat(onlyOne(lastSeen(ANA, justNow)).away()).isFalse();
        assertThat(onlyOne(lastSeen(ANA, justNow.minusMillis(1))).away()).isTrue();
        assertThat(onlyOne(lastSeen(ANA, null)).away()).isTrue();
        assertThat(onlyOne(lastSeen(ANA, null), solve(ANA, 1, 60, 0), solve(ANA, 2, 60, 0)).away()).isFalse();
        assertThat(onlyOne(left(ANA)).away()).isFalse();
    }

    @Test
    void noOneIsAwayInTheFirstSecondsOrOnceTheRaceIsOver() {
        List<MemberRow> silent = List.of(lastSeen(ANA, null));
        Instant early = START.plus(RaceStandings.AWAY_AFTER);

        assertThat(RaceStandings.of(party(PartyStatus.RUNNING), PUZZLES, silent, List.of(), early).getFirst().away()).isFalse();
        assertThat(RaceStandings.of(party(PartyStatus.FINISHED), PUZZLES, silent, List.of(), NOW).getFirst().away()).isFalse();
    }

    @Test
    void aLobbyKeepsTheOrderPlayersJoinedIn() {
        List<Standing> standings = RaceStandings.of(party(PartyStatus.LOBBY), PUZZLES,
                List.of(lastSeen(CAROL, null), lastSeen(ANA, null), lastSeen(BOB, null)), List.of(), NOW);

        assertThat(standings).extracting(s -> s.member().playerId()).containsExactly(CAROL, ANA, BOB);
        assertThat(standings).extracting(Standing::filledPercent).containsOnlyNulls();
    }
}
