package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.Attempt;
import dev.noahheller.pidoku.pidokuapi.attempt.AttemptRepository;
import dev.noahheller.pidoku.pidokuapi.attempt.AttemptResponse;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.TooEarlyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyPuzzle;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyState;
import dev.noahheller.pidoku.pidokuapi.party.PartyService.Party;
import dev.noahheller.pidoku.pidokuapi.party.PartyService.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleResponse;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * A party race: each member solves the party's puzzles in order, on their own board. Solving one
 * opens the next. Every solve is an ordinary attempt tied to the party (V24), completed and
 * hinted through the usual attempt endpoints, so it also counts on the puzzle's leaderboard. The
 * first puzzle's clock starts at the party's start, and each next one's when the one before was
 * solved, so a member's splits add up to their time from the start.
 */
@Service
public class RaceService {

    private final PartyService parties;
    private final AttemptRepository attempts;
    private final PuzzleRepository puzzles;
    private final JdbcClient jdbc;
    private final Clock clock;

    public RaceService(PartyService parties, AttemptRepository attempts, PuzzleRepository puzzles, JdbcClient jdbc,
                       Clock clock) {
        this.parties = parties;
        this.attempts = attempts;
        this.puzzles = puzzles;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * One of the race's puzzles for a member, with their attempt at it, started if it wasn't.
     *
     * @throws TooEarlyException      before the party's start, so no one sees a board early
     * @throws NotAllowedException    if the player isn't racing in it (never joined, or left)
     * @throws PartyConflictException if it isn't a running race, or the puzzle before isn't solved yet
     * @throws InvalidPartyException  if the party has no puzzle at that position
     */
    @Transactional
    public PartyPuzzle puzzle(Player player, String code, int position) {
        Party party = racing(player, code);
        List<PartyPuzzleRow> rows = parties.puzzles(party.id());
        if (position < 1 || position > rows.size()) {
            throw new InvalidPartyException("This party has " + rows.size() + " puzzle" + (rows.size() == 1 ? "" : "s") + ".");
        }
        Instant startedAt = party.startsAt();
        if (position > 1) {
            long previousPuzzle = rows.get(position - 2).puzzleId();
            startedAt = attempts.findInParty(player, previousPuzzle, party.id())
                    .map(Attempt::getCompletedAt)
                    .orElseThrow(() -> new PartyConflictException("Solve puzzle " + (position - 1) + " first."));
        }
        long puzzleId = rows.get(position - 1).puzzleId();
        // Asking again (a reload, another tab) answers with the attempt they have, solved or not:
        // inserting would start a second one beside a solved one (attempts_party_puzzle_key, V28).
        Instant from = startedAt;
        Attempt attempt = attempts.findInParty(player, puzzleId, party.id()).orElseGet(() -> {
            attempts.insertForParty(player.getId(), puzzleId, from, party.id());
            // Not inserted only when their unfinished attempt at the puzzle belongs to another party.
            return attempts.findInParty(player, puzzleId, party.id())
                    .orElseThrow(() -> new PartyConflictException("You're playing this puzzle in another party."));
        });
        Puzzle puzzle = puzzles.findById(puzzleId).orElseThrow();
        PuzzleResponse full = PuzzleResponse.from(puzzle);
        // No share code while it runs: a faster racer could pass a later puzzle on.
        PuzzleResponse shown = new PuzzleResponse(full.id(), null, full.difficulty(), full.size(), full.givens(),
                full.solution(), full.clueCount(), full.score(), full.dependency(), full.hardestStrategy(), null);
        return new PartyPuzzle(position, rows.size(), shown, AttemptResponse.from(attempt));
    }

    /**
     * Records how far a member has got, for the others' progress bars, and answers with the party
     * as they see it: a racer's game polls with this.
     *
     * @param position the puzzle they're on
     * @param filled   how many of its empty cells they've filled correctly
     * @throws InvalidPartyException if the numbers don't fit the party
     */
    @Transactional
    public PartyState progress(Player player, String code, int position, int filled) {
        Party party = parties.settle(parties.find(code).orElseThrow(() -> new PartyExceptions.PartyNotFoundException(code)));
        int count = parties.puzzles(party.id()).size();
        if (position < 1 || position > count || filled < 0 || filled > 625) {
            throw new InvalidPartyException("That isn't a place in this party's puzzles.");
        }
        if (party.status() == PartyStatus.RUNNING) {
            jdbc.sql("""
                            UPDATE party_members SET progress_position = :position, progress_filled = :filled, progress_at = :now
                            WHERE party_id = :party AND player_id = :player AND left_at IS NULL
                            """)
                    .param("position", position)
                    .param("filled", filled)
                    .param("now", PartyService.at(clock.instant()))
                    .param("party", party.id())
                    .param("player", player.getId())
                    .update();
        }
        return parties.state(player, party.code());
    }

    /** The party, if it's a race the player may play now. */
    private Party racing(Player player, String code) {
        Party party = parties.settle(parties.find(code).orElseThrow(() -> new PartyExceptions.PartyNotFoundException(code)));
        if (party.mode() != PartyMode.RACE) {
            throw new PartyConflictException("This party isn't a race.");
        }
        if (party.status() != PartyStatus.RUNNING) {
            throw new PartyConflictException(party.status() == PartyStatus.FINISHED ? "This race is over." : "This race hasn't started.");
        }
        if (!party.started(clock.instant())) {
            throw new TooEarlyException(party.startsAt());
        }
        boolean racing = parties.memberRow(party.id(), player.getId()).map(m -> m.leftAt() == null).orElse(false);
        if (!racing) {
            throw new NotAllowedException("You aren't in this race.");
        }
        return party;
    }
}
