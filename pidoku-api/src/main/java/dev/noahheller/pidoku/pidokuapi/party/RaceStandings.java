package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.RaceAttemptRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Split;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Who's ahead in a race. */
final class RaceStandings {

    /** A racer who hasn't reported for this long shows as away. */
    static final Duration AWAY_AFTER = Duration.ofSeconds(15);

    /**
     * Finishers by total time, then those still going by how far they've gotten, then those who left.
     * In a lobby everyone ties, which keeps them in the order they joined.
     */
    private static final Comparator<Standing> BEST_FIRST = Comparator
            .comparing((Standing s) -> s.member().left())
            .thenComparing(Standing::totalMs, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Standing::solved, Comparator.reverseOrder())
            .thenComparing(s -> s.filledPercent() == null ? 0 : s.filledPercent(), Comparator.reverseOrder());

    private RaceStandings() {
    }

    /** @param attempts every member's, each one's in the puzzles' order */
    static List<Standing> of(Party party, List<PartyPuzzleRow> puzzles, List<MemberRow> members,
                             List<RaceAttemptRow> attempts, Instant now) {
        Map<Long, List<RaceAttemptRow>> byPlayer = attempts.stream().collect(Collectors.groupingBy(RaceAttemptRow::playerId));
        List<Standing> standings = members.stream()
                .map(m -> standing(party, puzzles, m, byPlayer.getOrDefault(m.playerId(), List.of()), now))
                .sorted(BEST_FIRST)
                .toList();
        return ranked(standings);
    }

    private static Standing standing(Party party, List<PartyPuzzleRow> puzzles, MemberRow member,
                                     List<RaceAttemptRow> attempts, Instant now) {
        List<RaceAttemptRow> solved = attempts.stream().filter(a -> a.completedAt() != null).toList();
        boolean finished = solved.size() == puzzles.size();
        Instant finishedAt = finished ? solved.getLast().completedAt() : null;
        Long totalMs = finished ? solved.stream().mapToLong(a -> a.elapsedMs() + a.penaltyMs()).sum() : null;
        long penaltyMs = solved.stream().mapToLong(RaceAttemptRow::penaltyMs).sum();
        // Hints count as soon as they're taken; mistakes only once the puzzle's solved.
        int hintsUsed = attempts.stream().mapToInt(RaceAttemptRow::hintsUsed).sum();
        int mistakes = solved.stream().mapToInt(RaceAttemptRow::mistakes).sum();
        List<Split> splits = solved.stream().map(a -> new Split(a.position(), a.elapsedMs(), a.penaltyMs())).toList();
        return new Standing(member, solved.size(), filledPercent(party, puzzles, member, solved.size(), now),
                !finished && away(party, member, now), null, finishedAt, totalMs, penaltyMs, mistakes, hintsUsed, splits, null);
    }

    /**
     * How much of the puzzle they're on they've filled in, by their game's last report: 0 until it
     * reports from that puzzle, 100 once they've solved them all, null before the start.
     */
    private static Integer filledPercent(Party party, List<PartyPuzzleRow> puzzles, MemberRow member, int solved, Instant now) {
        if (solved == puzzles.size()) {
            return 100;
        }
        if (!party.started(now)) {
            return null;
        }
        PartyPuzzleRow current = puzzles.get(solved);
        boolean reported = member.progressPosition() != null && member.progressPosition() == current.position()
                && member.progressFilled() != null;
        if (!reported || current.emptyCells() == 0) {
            return 0;
        }
        return Math.min(100, member.progressFilled() * 100 / current.emptyCells());
    }

    /** Whether someone still racing has gone quiet (tab hidden, closed). Everyone gets {@link #AWAY_AFTER} from the start. */
    private static boolean away(Party party, MemberRow member, Instant now) {
        if (party.status() != PartyStatus.RUNNING || member.left()) {
            return false;
        }
        Instant quietSince = now.minus(AWAY_AFTER);
        return party.startsAt().isBefore(quietSince)
                && (member.progressAt() == null || member.progressAt().isBefore(quietSince));
    }

    /** Ranks those who finished: 1 for the fastest, and the same for equal times. Leaving gives up the rank. */
    private static List<Standing> ranked(List<Standing> standings) {
        List<Long> times = standings.stream().filter(RaceStandings::isRanked).map(Standing::totalMs).toList();
        // The times are in order, so the first equal one is as many places down as there are faster ones.
        return standings.stream().map(s -> isRanked(s) ? s.withRank(times.indexOf(s.totalMs()) + 1) : s).toList();
    }

    private static boolean isRanked(Standing standing) {
        return standing.totalMs() != null && !standing.member().left();
    }
}
