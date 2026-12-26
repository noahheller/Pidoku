package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.common.RollingLimit;
import dev.noahheller.pidoku.pidokuapi.common.RollingLimit.Remaining;
import dev.noahheller.pidoku.pidokuapi.common.ShareCodeGenerator;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyLimitException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyNotFoundException;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.MemberRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Allowance;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyState;
import dev.noahheller.pidoku.pidokuapi.player.GoogleRequiredException;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerLocks;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Parties (V24): a host opens one, players join its lobby through its link, and the host starts
 * it. Everyone then gets the same 1 to {@value #MAX_PUZZLES} pool puzzles at the same moment,
 * {@link #COUNTDOWN} after the host pressed Start, so a cold start or a slow phone doesn't give
 * anyone a head start. Every time is the server's, measured from that moment.
 *
 * <p>Nothing runs in the background: a party moves on (an old lobby closes, a race ends) when
 * someone next looks at it, which in a running party is every few seconds (see
 * {@link PartyState#pollAfterMs()}).
 *
 * <p>A player without a supporter badge may start {@value #FREE_PARTIES} parties a week: a party's
 * polling keeps the API busy for as long as it runs. Hosting needs a Google sign-in, so that limit
 * can't be dodged. A lobby that's never started doesn't count. Anyone may join.
 */
@Service
public class PartyService {

    /** How many parties a week a player without a supporter badge may start. */
    public static final int FREE_PARTIES = 3;
    /** The rolling window {@link #FREE_PARTIES} counts over. */
    public static final Duration WINDOW = Duration.ofDays(7);
    private static final RollingLimit LIMIT = new RollingLimit(FREE_PARTIES, WINDOW);
    /** How many players a party holds, host included. */
    public static final int MAX_MEMBERS = 8;
    /** How many puzzles a party may have. */
    public static final int MAX_PUZZLES = 3;
    /** How long a lobby stays open without being started. */
    public static final Duration LOBBY_TTL = Duration.ofMinutes(30);
    /** From pressing Start to the boards being shown. */
    public static final Duration COUNTDOWN = Duration.ofSeconds(5);
    /** How long a party may run before it ends, finished or not. */
    public static final Duration TIME_LIMIT = Duration.ofHours(2);

    private final PartyRepository parties;
    private final CoopRepository coop;
    private final PartyStateAssembler states;
    private final PlayerLocks playerLocks;
    private final PuzzleService puzzleService;
    private final ShareCodeGenerator codes;
    private final Clock clock;

    public PartyService(PartyRepository parties, CoopRepository coop, PartyStateAssembler states, PlayerLocks playerLocks,
                        PuzzleService puzzleService, ShareCodeGenerator codes, Clock clock) {
        this.parties = parties;
        this.coop = coop;
        this.states = states;
        this.playerLocks = playerLocks;
        this.puzzleService = puzzleService;
        this.codes = codes;
        this.clock = clock;
    }

    /** How many parties the player may start this week. */
    @Transactional(readOnly = true)
    public Allowance allowance(Player player) {
        Remaining remaining = remaining(player, clock.instant());
        return new Allowance(FREE_PARTIES, remaining.left(), remaining.nextAt(), player.isGoogle());
    }

    /** How many parties the player may still start. */
    private Remaining remaining(Player player, Instant now) {
        if (player.isSupporter(now)) {
            return Remaining.UNLIMITED;
        }
        return LIMIT.remaining(parties.startedAfter(player.getId(), LIMIT.since(now)));
    }

    /** @throws PartyLimitException if they've used this week's parties */
    private void requireOneLeft(Player player, Instant now) {
        Remaining remaining = remaining(player, now);
        if (remaining.none()) {
            throw new PartyLimitException(remaining.nextAt());
        }
    }

    /**
     * Opens a party with the player as its host and only member. Closes a lobby they already had
     * open. Doesn't count toward the weekly limit until it starts, but fails up front if they
     * have none left.
     *
     * @param difficulties the puzzles' difficulties, in order: 1 to {@value #MAX_PUZZLES}
     * @throws GoogleRequiredException if the player hasn't signed in with Google
     * @throws InvalidPartyException   for no difficulties or too many
     * @throws PartyLimitException     if they've used this week's parties
     */
    @Transactional
    public PartyState create(Player player, PartyMode mode, List<Difficulty> difficulties, boolean sharedNotes) {
        validate(mode, difficulties);
        return state(player, open(player, mode, difficulties, sharedNotes).code());
    }

    /** @throws InvalidPartyException for no mode, or no difficulties or too many */
    private static void validate(PartyMode mode, List<Difficulty> difficulties) {
        if (mode == null) {
            throw new InvalidPartyException("Choose a mode: race or coop.");
        }
        if (difficulties == null || difficulties.isEmpty() || difficulties.size() > MAX_PUZZLES
                || difficulties.contains(null)) {
            throw new InvalidPartyException("A party has 1 to " + MAX_PUZZLES + " puzzles.");
        }
    }

    /**
     * Opens a lobby with the player as host and only member, closing one they already had open.
     *
     * @throws GoogleRequiredException if the player hasn't signed in with Google
     * @throws PartyLimitException     if they've used this week's parties
     */
    private Party open(Player player, PartyMode mode, List<Difficulty> difficulties, boolean sharedNotes) {
        if (!player.isGoogle()) {
            throw new GoogleRequiredException("Sign in with Google to host a party.");
        }
        // One at a time per host, for the open-lobby rule and the limit.
        playerLocks.lock(player.getId());
        Instant now = clock.instant();
        requireOneLeft(player, now);
        parties.cancelLobbiesOf(player.getId());
        String code = codes.nextUnused("party code", c -> parties.find(c).isPresent());
        Party party = parties.insert(code, mode, player.getId(), sharesNotes(mode, sharedNotes), now);
        parties.replacePuzzles(party.id(), difficulties);
        parties.addMember(party.id(), player.getId(), now);
        return party;
    }

    /** Only a co-op team has notes to share. */
    private static boolean sharesNotes(PartyMode mode, boolean sharedNotes) {
        return mode == PartyMode.COOP && sharedNotes;
    }

    /**
     * Changes a lobby's mode, puzzles and whether co-op notes are shared (host only). Its puzzles
     * aren't picked until it starts, so the new difficulties simply replace the old ones.
     *
     * @throws NotAllowedException    if the player isn't the host
     * @throws PartyConflictException if it has started or closed
     * @throws InvalidPartyException  for no mode, or no difficulties or too many
     */
    @Transactional
    public PartyState settings(Player player, String code, PartyMode mode, List<Difficulty> difficulties,
                               boolean sharedNotes) {
        validate(mode, difficulties);
        Party party = lockAsHost(player, code, "change the party");
        requireLobby(party);
        parties.updateSettings(party.id(), mode, sharesNotes(mode, sharedNotes));
        parties.replacePuzzles(party.id(), difficulties);
        return state(player, party.code());
    }

    /**
     * Opens a rematch of a finished party (host only): a new lobby with the same mode and puzzles'
     * difficulties, which the finished party then points at ({@link PartyState#rematchCode()}), so
     * the others on its results page follow. Asking again while that lobby is open, or its party is
     * running, answers with it. Counts toward the weekly limit when it starts, like any party.
     *
     * @throws NotAllowedException    if the player isn't the host
     * @throws PartyConflictException if the party hasn't finished
     * @throws PartyLimitException    if the host has used this week's parties
     */
    @Transactional
    public PartyState rematch(Player player, String code) {
        Party party = lockAsHost(player, code, "start a rematch");
        if (party.status() != PartyStatus.FINISHED) {
            throw new PartyConflictException("A rematch can only follow a finished party.");
        }
        Optional<Party> current = rematchOf(party);
        if (current.isPresent()) {
            return state(player, current.get().code());
        }
        List<Difficulty> difficulties = parties.puzzles(party.id()).stream().map(PartyPuzzleRow::difficulty).toList();
        Party rematch = open(player, party.mode(), difficulties, party.sharedNotes());
        parties.setRematch(party.id(), rematch.id());
        return state(player, rematch.code());
    }

    /** The party's rematch while it's still open or running; not once it has closed or finished. */
    private Optional<Party> rematchOf(Party party) {
        if (party.rematchId() == null) {
            return Optional.empty();
        }
        return parties.findById(party.rematchId())
                .map(this::settle)
                .filter(r -> r.status() == PartyStatus.LOBBY || r.status() == PartyStatus.RUNNING);
    }

    /**
     * Joins a party's lobby. Joining a party the player is already in changes nothing.
     *
     * @throws PartyNotFoundException if there's no such party
     * @throws PartyConflictException if it has started or closed, or is full
     */
    @Transactional
    public PartyState join(Player player, String code) {
        Party party = lock(code);
        Optional<MemberRow> existing = parties.member(party.id(), player.getId());
        if (existing.isPresent()) {
            if (existing.get().left()) {
                throw new PartyConflictException("You left this party.");
            }
            return state(player, party.code());
        }
        if (party.status() == PartyStatus.FINISHED) {
            throw new PartyConflictException("This party has finished.");
        }
        requireLobby(party);
        // None has left partway: that takes a started party.
        if (parties.countPlaying(party.id()) >= MAX_MEMBERS) {
            throw new PartyConflictException("This party is full: it holds " + MAX_MEMBERS + " players.");
        }
        parties.addMember(party.id(), player.getId(), clock.instant());
        return state(player, party.code());
    }

    /**
     * Leaves a party. Leaving a lobby takes the player out of it; the host leaving closes it for
     * everyone. Leaving once it has started is giving up: they stay listed, as having left, and
     * can't come back. Leaving a party they aren't in, or one that's over, changes nothing.
     */
    @Transactional
    public void leave(Player player, String code) {
        Party party = lock(code);
        if (!parties.isPlaying(party.id(), player.getId())) {
            return;
        }
        if (party.status() == PartyStatus.LOBBY) {
            if (party.isHost(player.getId())) {
                parties.setStatus(party.id(), PartyStatus.LOBBY, PartyStatus.CANCELLED, null);
            } else {
                parties.removeMember(party.id(), player.getId());
            }
        } else if (party.status() == PartyStatus.RUNNING) {
            parties.markLeft(party.id(), player.getId(), clock.instant());
            // Their unfinished race attempt goes, so the puzzle isn't left open with the party's clock.
            parties.deleteUnfinishedAttempts(party.id(), player.getId());
            settle(party);
        }
    }

    /**
     * Starts the party: picks its puzzles, preferring ones none of the members has played, and
     * shows them to everyone {@link #COUNTDOWN} from now. Counts toward the host's weekly limit.
     *
     * @throws NotAllowedException    if the player isn't the host
     * @throws PartyConflictException if it isn't a lobby any more, or has fewer than two players
     * @throws PartyLimitException    if the host has used this week's parties
     * @throws dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleUnavailableException if the pool has
     *         no puzzle of a difficulty to give them
     */
    @Transactional
    public PartyState start(Player player, String code) {
        Party party = lockAsHost(player, code, "start the party");
        requireLobby(party);
        List<Long> memberIds = parties.memberIds(party.id());
        if (memberIds.size() < 2) {
            throw new PartyConflictException("Wait for at least one more player to join.");
        }
        Instant now = clock.instant();
        requireOneLeft(player, now);
        pickPuzzles(party, memberIds);
        parties.start(party.id(), now, now.plus(COUNTDOWN));
        return state(player, party.code());
    }

    private void pickPuzzles(Party party, List<Long> memberIds) {
        List<Long> picked = new ArrayList<>();
        for (PartyPuzzleRow row : parties.puzzles(party.id())) {
            Puzzle puzzle = puzzleService.forParty(row.difficulty(), memberIds, picked);
            picked.add(puzzle.getId());
            parties.setPuzzle(party.id(), row.position(), puzzle.getId());
            if (party.mode() == PartyMode.COOP) {
                coop.insertBoard(party.id(), row.position(), puzzle.getGivens());
            }
        }
    }

    /**
     * The party as the player sees it, anyone signed in may look (to join from its link). Moves it
     * on first if it's due: see {@link #settle}.
     *
     * @throws PartyNotFoundException if there's no such party
     */
    @Transactional
    public PartyState state(Player player, String code) {
        Party party = current(code);
        String rematchCode = party.status() == PartyStatus.FINISHED ? rematchOf(party).map(Party::code).orElse(null) : null;
        return states.assemble(party, player, rematchCode);
    }

    /**
     * The party with this code, moved on if it's due.
     *
     * @throws PartyNotFoundException if there's no such party
     */
    Party current(String code) {
        return settle(parties.find(code).orElseThrow(() -> new PartyNotFoundException(code)));
    }

    /** {@link #current}, row-locked until the transaction ends, to change it. */
    private Party lock(String code) {
        return settle(parties.lock(code).orElseThrow(() -> new PartyNotFoundException(code)));
    }

    /**
     * {@link #lock} for what only the host may do.
     *
     * @param action what that is, for the error
     * @throws NotAllowedException if the player isn't the host
     */
    private Party lockAsHost(Player player, String code, String action) {
        Party party = lock(code);
        if (!party.isHost(player.getId())) {
            throw new NotAllowedException("Only the host can " + action + ".");
        }
        return party;
    }

    /** @throws PartyConflictException if the party has started or closed */
    private static void requireLobby(Party party) {
        if (party.status() != PartyStatus.LOBBY) {
            throw new PartyConflictException(party.status() == PartyStatus.CANCELLED
                    ? "This party has closed." : "This party has already started.");
        }
    }

    /** @throws InvalidPartyException if the party has no puzzle at this position */
    static PartyPuzzleRow puzzleAt(List<PartyPuzzleRow> puzzles, int position) {
        if (position < 1 || position > puzzles.size()) {
            throw new InvalidPartyException("This party has " + puzzles.size() + " puzzle" + (puzzles.size() == 1 ? "" : "s") + ".");
        }
        return puzzles.get(position - 1);
    }

    /**
     * Moves the party on if it's due: a lobby past {@link #LOBBY_TTL} closes; a running party
     * finishes once everyone still in it has finished every puzzle (or filled every board), or
     * {@link #TIME_LIMIT} after its start. Unfinished race attempts of a finished party are
     * deleted, so their puzzles aren't left open on the party's clock.
     *
     * <p>Polls call this without locking the party, so it may have moved on since {@code party} was
     * read (the host started it, another poll finished it). Then it's left as it is now.
     *
     * @return the party as it is now
     */
    Party settle(Party party) {
        Instant now = clock.instant();
        if (party.status() == PartyStatus.LOBBY && party.lobbyExpiresAt().isBefore(now)) {
            parties.setStatus(party.id(), PartyStatus.LOBBY, PartyStatus.CANCELLED, null);
            return parties.findById(party.id()).orElseThrow();
        }
        if (party.status() != PartyStatus.RUNNING || !party.started(now)) {
            return party;
        }
        Optional<Instant> finishedAt = finishedAt(party, now);
        if (finishedAt.isEmpty()) {
            return party;
        }
        if (parties.setStatus(party.id(), PartyStatus.RUNNING, PartyStatus.FINISHED, finishedAt.get())) {
            parties.deleteUnfinishedAttempts(party.id());
        }
        return parties.findById(party.id()).orElseThrow();
    }

    /** When a running party ended; empty while it goes on. */
    private Optional<Instant> finishedAt(Party party, Instant now) {
        if (party.timeLimitAt().isBefore(now)) {
            return Optional.of(party.timeLimitAt());
        }
        if (parties.countPlaying(party.id()) == 0) {
            // Everyone gave up.
            return Optional.of(now);
        }
        return party.mode() == PartyMode.RACE ? parties.raceFinishedAt(party.id()) : coop.finishedAt(party.id());
    }
}
