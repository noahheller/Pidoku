package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.AttemptResponse;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleResponse;

import java.time.Instant;
import java.util.List;

/** What the party endpoints answer with. */
public final class PartyResponses {

    private PartyResponses() {
    }

    /**
     * How many more parties the player may host this week.
     *
     * @param freeParties how many a player without a supporter badge may start a week
     * @param partiesLeft how many they have left; null for supporters, who have no limit
     * @param nextPartyAt when another frees up, once they have none left; null otherwise
     * @param google      they've signed in with Google, which hosting needs
     */
    public record Allowance(int freeParties, Integer partiesLeft, Instant nextPartyAt, boolean google) {
    }

    /**
     * One puzzle of a member's race.
     *
     * @param elapsedMs from when they could start it (the party's start, or solving the one
     *                  before) to solving it
     * @param penaltyMs added for mistakes and hints, as on leaderboards
     */
    public record Split(int position, long elapsedMs, long penaltyMs) {
    }

    /**
     * Someone in the party, as another member sees them.
     *
     * @param profileId     for their profile, if the viewer may open it (as on leaderboards)
     * @param playerId      for a friend request, if the viewer may send one (signed in with
     *                      Google), never for the viewer themselves
     * @param friend        they're the viewer's friend
     * @param solved        how many of the party's puzzles they've solved (race)
     * @param filledPercent how much of the puzzle they're on they've filled in correctly, by their
     *                      game's last report; null before the start
     * @param away          they haven't reported for a while during the race (tab hidden, closed)
     * @param left          they gave up partway
     * @param rank          1 for the fastest of those who finished; null until they finish
     * @param totalMs       time from the start to solving the last puzzle, plus penalties; null until
     *                      they finish
     * @param penaltyMs     added so far for mistakes and hints
     * @param placed        correct digits they placed on the shared boards (co-op); null in a race
     */
    public record Member(String displayName, Long profileId, Long playerId, boolean friend, boolean you,
                         boolean host, int solved, Integer filledPercent, boolean away, boolean left, Integer rank,
                         Instant finishedAt, Long totalMs, long penaltyMs, int mistakes, int hintsUsed,
                         List<Split> splits, Integer placed) {
    }

    /**
     * A co-op party's shared board, the one being played: everyone's correct digits on it so far.
     *
     * @param values       the digits placed, givens included, flat and row-major; 0 for empty
     * @param version      goes up with every digit placed, so a poll can tell if anything changed
     * @param notes        the team's notes when the party shares them, one bitmask per cell (bit d:
     *                     digit d pencilled in); null when each player keeps their own
     * @param notesVersion goes up with every change to the shared notes, so an older answer can be
     *                     told from a newer one
     */
    public record CoopBoard(int position, int[] values, int version, Instant completedAt, int[] notes,
                            int notesVersion) {
    }

    /**
     * A party as one player sees it, polled by everyone in it.
     *
     * @param member         the viewer is in it
     * @param host           the viewer is its host
     * @param difficulties   its puzzles' difficulties, in order
     * @param shareCodes     its puzzles' share codes, once it's finished (not before, so a faster
     *                       racer can't pass a later puzzle on); empty until then
     * @param lobbyExpiresAt when an unstarted lobby closes; null once started
     * @param startsAt       when the boards are shown; null until the host starts it
     * @param serverTime     the server's clock, for counting down to {@code startsAt}
     * @param pollAfterMs    how long to wait before polling again; null once nothing will change
     * @param members        in the lobby by when they joined; once started, by standing
     * @param board          co-op: the board being played, for members; null otherwise
     * @param teamMs         co-op: the team's time once every board is filled, plus penalties
     * @param rematchCode    a finished party's rematch, while it's open or running; null otherwise
     * @param sharedNotes    co-op: the team shares one set of notes (see {@link CoopBoard#notes()})
     */
    public record PartyState(String code, PartyMode mode, PartyStatus status, boolean member, boolean host,
                             List<Difficulty> difficulties, List<String> shareCodes, Instant createdAt,
                             Instant lobbyExpiresAt, Instant startsAt, Instant finishedAt, Instant serverTime,
                             Long pollAfterMs, int maxMembers, List<Member> members, CoopBoard board, Long teamMs,
                             String rematchCode, boolean sharedNotes) {
    }

    /**
     * One of a race's puzzles, for a member once it's open to them.
     *
     * @param count   how many puzzles the race has
     * @param puzzle  without its share code until the party's finished
     * @param attempt the member's attempt at it: complete it, and ask for hints, through the usual
     *                attempt endpoints. Timed from {@code attempt.startedAt}.
     */
    public record PartyPuzzle(int position, int count, PuzzleResponse puzzle, AttemptResponse attempt) {
    }

    /**
     * One of a co-op party's puzzles, for a member once it's started.
     *
     * @param count     how many puzzles the party has
     * @param puzzle    with its solution (so a wrong digit shows at once), without its share code
     *                  until the party's finished
     * @param board     the shared board as it is now
     * @param startedAt when it opened: the party's start, or when the board before was filled
     */
    public record CoopPuzzle(int position, int count, PuzzleResponse puzzle, CoopBoard board, Instant startedAt) {
    }

    /**
     * What placing a digit on a shared board did.
     *
     * @param correct  it was right (whether it filled the cell, or someone had just filled it)
     * @param board    the board after it
     * @param mistakes the player's wrong digits in this party so far
     */
    public record MoveResult(boolean correct, CoopBoard board, int mistakes) {
    }
}
