package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopBoardRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Member;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyState;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/** Builds what a player sees of a party. Only reads: {@link PartyService} moves the party on first. */
@Component
class PartyStateAssembler {

    /** How often each kind of party is polled: a co-op board changes under its players, so the most often. */
    static final long LOBBY_POLL_MS = 3000;
    static final long RACE_POLL_MS = 2500;
    static final long COOP_POLL_MS = 1500;
    /** How often the results page polls, to follow a rematch. */
    static final long REMATCH_POLL_MS = 4000;
    /** How long after a party finishes it does. */
    static final Duration REMATCH_WINDOW = PartyService.LOBBY_TTL;

    private final PartyRepository parties;
    private final CoopRepository coop;
    private final Clock clock;

    PartyStateAssembler(PartyRepository parties, CoopRepository coop, Clock clock) {
        this.parties = parties;
        this.coop = coop;
        this.clock = clock;
    }

    /** @param rematchCode the party's rematch while it's open or running; null for none */
    PartyState assemble(Party party, Player viewer, String rematchCode) {
        Instant now = clock.instant();
        boolean isCoop = party.mode() == PartyMode.COOP;
        boolean finished = party.status() == PartyStatus.FINISHED;
        List<PartyPuzzleRow> puzzles = parties.puzzles(party.id());
        List<MemberRow> members = parties.members(party.id(), viewer.getId());
        boolean playing = members.stream().anyMatch(m -> m.playerId() == viewer.getId() && !m.left());
        List<Standing> standings = isCoop
                ? CoopStandings.of(members, coop.moves(party.id()))
                : RaceStandings.of(party, puzzles, members, parties.raceAttempts(party.id()), now);
        List<CoopBoardRow> boards = isCoop ? coop.boards(party.id()) : List.of();
        CoopBoard board = isCoop && playing && party.started(now)
                ? CoopStandings.openBoard(boards).response(party.sharedNotes()) : null;

        return new PartyState(party.code(), party.mode(), party.status(), playing, party.isHost(viewer.getId()),
                puzzles.stream().map(PartyPuzzleRow::difficulty).toList(),
                finished ? puzzles.stream().map(PartyPuzzleRow::shareCode).toList() : List.of(),
                party.createdAt(), party.status() == PartyStatus.LOBBY ? party.lobbyExpiresAt() : null,
                party.startsAt(), party.finishedAt(), now, pollAfterMs(party, rematchCode, now), PartyService.MAX_MEMBERS,
                standings.stream().map(s -> member(party, s, viewer)).toList(), board,
                isCoop && finished ? CoopStandings.teamMs(party, boards, standings) : null,
                rematchCode, party.sharedNotes());
    }

    private static Long pollAfterMs(Party party, String rematchCode, Instant now) {
        return switch (party.status()) {
            case LOBBY -> LOBBY_POLL_MS;
            case RUNNING -> party.mode() == PartyMode.COOP ? COOP_POLL_MS : RACE_POLL_MS;
            // Its results page watches for a rematch for a while, so the others can follow the host.
            // Also after one closed unstarted: the host may open another.
            case FINISHED -> rematchCode == null && party.finishedAt().plus(REMATCH_WINDOW).isAfter(now)
                    ? REMATCH_POLL_MS : null;
            case CANCELLED -> null;
        };
    }

    private static Member member(Party party, Standing standing, Player viewer) {
        MemberRow row = standing.member();
        boolean you = row.playerId() == viewer.getId();
        Long profileId = row.profileVisibility().visibleTo(you, row.friend()) ? row.playerId() : null;
        Long requestId = viewer.isGoogle() && !you ? row.playerId() : null;
        return new Member(row.displayName(), profileId, requestId, row.friend(), you, party.isHost(row.playerId()),
                standing.solved(), standing.filledPercent(), standing.away(), row.left(), standing.rank(), standing.finishedAt(),
                standing.totalMs(), standing.penaltyMs(), standing.mistakes(), standing.hintsUsed(), standing.splits(),
                standing.placed());
    }
}
