package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.attempt.Penalties;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.GoogleRequiredException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyLimitException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyNotFoundException;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Allowance;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Member;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyState;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Split;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.ProfileVisibility;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.ShareCodeGenerator;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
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
 * <p>Hosting needs a Google sign-in, and a player without a supporter badge may start
 * {@value #FREE_PARTIES} parties a week: a party's polling keeps the API busy for as long as it
 * runs. A lobby that's never started doesn't count. Anyone may join.
 */
@Service
public class PartyService {

    /** How many parties a week a player without a supporter badge may start. */
    public static final int FREE_PARTIES = 3;
    /** The rolling window {@link #FREE_PARTIES} counts over. */
    public static final Duration WINDOW = Duration.ofDays(7);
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
    /** A racer who hasn't reported for this long shows as away. */
    static final Duration AWAY_AFTER = Duration.ofSeconds(15);
    /** How long after a party finishes its results page keeps polling, to follow a rematch. */
    static final Duration REMATCH_WINDOW = LOBBY_TTL;
    /** How often it polls meanwhile. */
    static final long REMATCH_POLL_MS = 4000L;

    private final JdbcClient jdbc;
    private final PuzzleService puzzleService;
    private final ShareCodeGenerator codes;
    private final Clock clock;

    public PartyService(JdbcClient jdbc, PuzzleService puzzleService, ShareCodeGenerator codes, Clock clock) {
        this.jdbc = jdbc;
        this.puzzleService = puzzleService;
        this.codes = codes;
        this.clock = clock;
    }

    /** A party's row. */
    record Party(long id, String code, PartyMode mode, Long hostId, PartyStatus status, Instant createdAt,
                 Instant startsAt, Instant finishedAt, Long rematchId, boolean sharedNotes) {

        boolean started(Instant now) {
            return startsAt != null && !now.isBefore(startsAt);
        }
    }

    /** One of a party's puzzles. {@code puzzleId} is null until the party starts. */
    record PartyPuzzleRow(int position, Difficulty difficulty, Long puzzleId, String shareCode, int emptyCells) {
    }

    /** How many parties the player may start this week. */
    @Transactional(readOnly = true)
    public Allowance allowance(Player player) {
        Instant now = clock.instant();
        Left left = left(player, now);
        return new Allowance(FREE_PARTIES, left.left(), left.nextAt(), player.isGoogle());
    }

    private record Left(Integer left, Instant nextAt) {
    }

    private Left left(Player player, Instant now) {
        if (player.isSupporter(now)) {
            return new Left(null, null);
        }
        List<OffsetDateTime> starts = jdbc.sql("""
                        SELECT started_at FROM parties
                        WHERE host_id = :player AND started_at > :since ORDER BY started_at
                        """)
                .param("player", player.getId())
                .param("since", at(now.minus(WINDOW)))
                .query(OffsetDateTime.class).list();
        int left = Math.max(0, FREE_PARTIES - starts.size());
        // Another frees up once enough of the oldest have left the window to bring the count under the limit.
        Instant nextAt = left > 0 ? null : starts.get(starts.size() - FREE_PARTIES).toInstant().plus(WINDOW);
        return new Left(left, nextAt);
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
        return state(player, open(player, mode, difficulties, sharedNotes));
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
     * @return its code
     * @throws GoogleRequiredException if the player hasn't signed in with Google
     * @throws PartyLimitException     if they've used this week's parties
     */
    private String open(Player player, PartyMode mode, List<Difficulty> difficulties, boolean sharedNotes) {
        if (!player.isGoogle()) {
            throw new GoogleRequiredException();
        }
        // One at a time per host, for the open-lobby rule and the limit.
        jdbc.sql("SELECT id FROM players WHERE id = :id FOR UPDATE").param("id", player.getId()).query(Long.class).single();
        Instant now = clock.instant();
        Left left = left(player, now);
        if (left.left() != null && left.left() == 0) {
            throw new PartyLimitException(left.nextAt());
        }
        jdbc.sql("UPDATE parties SET status = 'CANCELLED' WHERE host_id = :host AND status = 'LOBBY'")
                .param("host", player.getId())
                .update();
        String code = codes.nextUnused("party code", c -> find(c).isPresent());
        long partyId = jdbc.sql("""
                        INSERT INTO parties (code, mode, host_id, created_at, shared_notes)
                        VALUES (:code, :mode, :host, :now, :sharedNotes) RETURNING id
                        """)
                .param("code", code)
                .param("mode", mode.name())
                .param("sharedNotes", mode == PartyMode.COOP && sharedNotes)
                .param("host", player.getId())
                .param("now", at(now))
                .query(Long.class).single();
        insertPuzzles(partyId, difficulties);
        addMember(partyId, player.getId(), now);
        return code;
    }

    /** The party's puzzles, by difficulty: picked when it starts. */
    private void insertPuzzles(long partyId, List<Difficulty> difficulties) {
        for (int i = 0; i < difficulties.size(); i++) {
            jdbc.sql("INSERT INTO party_puzzles (party_id, position, difficulty) VALUES (:party, :position, :difficulty)")
                    .param("party", partyId)
                    .param("position", i + 1)
                    .param("difficulty", difficulties.get(i).name())
                    .update();
        }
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
        Party party = settle(lock(code));
        if (!Objects.equals(party.hostId(), player.getId())) {
            throw new NotAllowedException("Only the host can change the party.");
        }
        if (party.status() != PartyStatus.LOBBY) {
            throw new PartyConflictException(party.status() == PartyStatus.CANCELLED
                    ? "This party has closed." : "This party has already started.");
        }
        jdbc.sql("UPDATE parties SET mode = :mode, shared_notes = :sharedNotes WHERE id = :id")
                .param("mode", mode.name())
                .param("sharedNotes", mode == PartyMode.COOP && sharedNotes)
                .param("id", party.id())
                .update();
        jdbc.sql("DELETE FROM party_puzzles WHERE party_id = :party").param("party", party.id()).update();
        insertPuzzles(party.id(), difficulties);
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
        Party party = settle(lock(code));
        if (!Objects.equals(party.hostId(), player.getId())) {
            throw new NotAllowedException("Only the host can start a rematch.");
        }
        if (party.status() != PartyStatus.FINISHED) {
            throw new PartyConflictException("A rematch can only follow a finished party.");
        }
        Optional<Party> current = rematchOf(party);
        if (current.isPresent()) {
            return state(player, current.get().code());
        }
        List<Difficulty> difficulties = puzzles(party.id()).stream().map(PartyPuzzleRow::difficulty).toList();
        String rematch = open(player, party.mode(), difficulties, party.sharedNotes());
        jdbc.sql("UPDATE parties SET rematch_id = (SELECT id FROM parties WHERE code = :rematch) WHERE id = :id")
                .param("rematch", rematch).param("id", party.id()).update();
        return state(player, rematch);
    }

    /** The party's rematch while it's still open or running; not once it has closed or finished. */
    private Optional<Party> rematchOf(Party party) {
        if (party.rematchId() == null) {
            return Optional.empty();
        }
        return jdbc.sql("SELECT * FROM parties WHERE id = :id")
                .param("id", party.rematchId())
                .query(PartyService::party)
                .optional()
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
        Party party = settle(lock(code));
        Optional<MemberRow> existing = memberRow(party.id(), player.getId());
        if (existing.isPresent()) {
            if (existing.get().leftAt() != null) {
                throw new PartyConflictException("You left this party.");
            }
            return state(player, party.code());
        }
        switch (party.status()) {
            case LOBBY -> {
            }
            case RUNNING -> throw new PartyConflictException("This party has already started.");
            case FINISHED -> throw new PartyConflictException("This party has finished.");
            case CANCELLED -> throw new PartyConflictException("This party has closed.");
        }
        int members = jdbc.sql("SELECT count(*) FROM party_members WHERE party_id = :party")
                .param("party", party.id()).query(Integer.class).single();
        if (members >= MAX_MEMBERS) {
            throw new PartyConflictException("This party is full: it holds " + MAX_MEMBERS + " players.");
        }
        addMember(party.id(), player.getId(), clock.instant());
        return state(player, party.code());
    }

    /**
     * Leaves a party. Leaving a lobby takes the player out of it; the host leaving closes it for
     * everyone. Leaving once it has started is giving up: they stay listed, as having left, and
     * can't come back. Leaving a party they aren't in, or one that's over, changes nothing.
     */
    @Transactional
    public void leave(Player player, String code) {
        Party party = settle(lock(code));
        Optional<MemberRow> member = memberRow(party.id(), player.getId());
        if (member.isEmpty() || member.get().leftAt() != null) {
            return;
        }
        if (party.status() == PartyStatus.LOBBY) {
            if (Objects.equals(party.hostId(), player.getId())) {
                setStatus(party.id(), PartyStatus.LOBBY, PartyStatus.CANCELLED, null);
            } else {
                jdbc.sql("DELETE FROM party_members WHERE party_id = :party AND player_id = :player")
                        .param("party", party.id()).param("player", player.getId()).update();
            }
        } else if (party.status() == PartyStatus.RUNNING) {
            jdbc.sql("UPDATE party_members SET left_at = :now WHERE party_id = :party AND player_id = :player")
                    .param("now", at(clock.instant()))
                    .param("party", party.id()).param("player", player.getId()).update();
            // Their unfinished race attempt goes, so the puzzle isn't left open with the party's clock.
            jdbc.sql("DELETE FROM attempts WHERE party_id = :party AND player_id = :player AND completed_at IS NULL")
                    .param("party", party.id()).param("player", player.getId()).update();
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
        Party party = settle(lock(code));
        if (!Objects.equals(party.hostId(), player.getId())) {
            throw new NotAllowedException("Only the host can start the party.");
        }
        if (party.status() != PartyStatus.LOBBY) {
            throw new PartyConflictException(party.status() == PartyStatus.CANCELLED
                    ? "This party has closed." : "This party has already started.");
        }
        List<Long> memberIds = jdbc.sql("SELECT player_id FROM party_members WHERE party_id = :party")
                .param("party", party.id()).query(Long.class).list();
        if (memberIds.size() < 2) {
            throw new PartyConflictException("Wait for at least one more player to join.");
        }
        Instant now = clock.instant();
        Left left = left(player, now);
        if (left.left() != null && left.left() == 0) {
            throw new PartyLimitException(left.nextAt());
        }
        List<Long> picked = new ArrayList<>();
        for (PartyPuzzleRow row : puzzles(party.id())) {
            Puzzle puzzle = puzzleService.forParty(row.difficulty(), memberIds, picked);
            picked.add(puzzle.getId());
            jdbc.sql("UPDATE party_puzzles SET puzzle_id = :puzzle WHERE party_id = :party AND position = :position")
                    .param("puzzle", puzzle.getId())
                    .param("party", party.id())
                    .param("position", row.position())
                    .update();
            if (party.mode() == PartyMode.COOP) {
                jdbc.sql("INSERT INTO coop_boards (party_id, position, board) VALUES (:party, :position, :board)")
                        .param("party", party.id())
                        .param("position", row.position())
                        .param("board", puzzle.getGivens())
                        .update();
            }
        }
        jdbc.sql("""
                        UPDATE parties SET status = 'RUNNING', started_at = :now, starts_at = :startsAt
                        WHERE id = :id
                        """)
                .param("now", at(now))
                .param("startsAt", at(now.plus(COUNTDOWN)))
                .param("id", party.id())
                .update();
        return state(player, party.code());
    }

    /**
     * The party as the player sees it, anyone signed in may look (to join from its link). Moves it
     * on first if it's due: see {@link #settle}.
     *
     * @throws PartyNotFoundException if there's no such party
     */
    @Transactional
    public PartyState state(Player player, String code) {
        Party party = settle(find(code).orElseThrow(() -> new PartyNotFoundException(code)));
        Instant now = clock.instant();
        List<PartyPuzzleRow> puzzles = puzzles(party.id());
        List<MemberRow> rows = members(party.id(), player.getId());
        boolean member = rows.stream().anyMatch(r -> r.playerId() == player.getId() && r.leftAt() == null);
        Map<Long, List<AttemptRow>> attempts = party.mode() == PartyMode.RACE ? raceAttempts(party.id()) : Map.of();
        Map<Long, int[]> moves = party.mode() == PartyMode.COOP ? coopMoves(party.id()) : Map.of();

        List<Member> members = new ArrayList<>();
        for (MemberRow row : rows) {
            members.add(party.mode() == PartyMode.RACE
                    ? raceMember(party, row, player, puzzles, attempts.getOrDefault(row.playerId(), List.of()), now)
                    : coopMember(party, row, player, moves.getOrDefault(row.playerId(), new int[2])));
        }
        if (party.status() == PartyStatus.RUNNING || party.status() == PartyStatus.FINISHED) {
            members = party.mode() == PartyMode.RACE ? ranked(members) : byPlaced(members);
        }

        List<CoopBoardRow> boards = party.mode() == PartyMode.COOP ? coopBoards(party.id()) : List.of();
        CoopBoard board = member && party.started(now) ? openBoard(boards, party.sharedNotes()) : null;
        Long teamMs = party.mode() == PartyMode.COOP && party.status() == PartyStatus.FINISHED
                ? teamMs(party, boards, members) : null;

        String rematchCode = party.status() == PartyStatus.FINISHED ? rematchOf(party).map(Party::code).orElse(null) : null;
        Long pollAfterMs = switch (party.status()) {
            case LOBBY -> 3000L;
            case RUNNING -> party.mode() == PartyMode.COOP ? 1500L : 2500L;
            // Its results page watches for a rematch for a while, so the others can follow the host.
            // Also after one closed unstarted: the host may open another.
            case FINISHED -> rematchCode == null && party.finishedAt().plus(REMATCH_WINDOW).isAfter(now)
                    ? REMATCH_POLL_MS : null;
            case CANCELLED -> null;
        };
        List<String> shareCodes = party.status() == PartyStatus.FINISHED
                ? puzzles.stream().map(PartyPuzzleRow::shareCode).toList() : List.of();
        return new PartyState(party.code(), party.mode(), party.status(), member,
                Objects.equals(party.hostId(), player.getId()),
                puzzles.stream().map(PartyPuzzleRow::difficulty).toList(), shareCodes, party.createdAt(),
                party.status() == PartyStatus.LOBBY ? party.createdAt().plus(LOBBY_TTL) : null,
                party.startsAt(), party.finishedAt(), now, pollAfterMs, MAX_MEMBERS, members, board, teamMs,
                rematchCode, party.sharedNotes());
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
        if (party.status() == PartyStatus.LOBBY && party.createdAt().plus(LOBBY_TTL).isBefore(now)) {
            setStatus(party.id(), PartyStatus.LOBBY, PartyStatus.CANCELLED, null);
            return find(party.code()).orElseThrow();
        }
        if (party.status() != PartyStatus.RUNNING || !party.started(now)) {
            return party;
        }
        int playing = jdbc.sql("SELECT count(*) FROM party_members WHERE party_id = :party AND left_at IS NULL")
                .param("party", party.id()).query(Integer.class).single();
        Instant finishedAt = null;
        if (party.startsAt().plus(TIME_LIMIT).isBefore(now)) {
            finishedAt = party.startsAt().plus(TIME_LIMIT);
        } else if (playing == 0) {
            // Everyone gave up.
            finishedAt = now;
        } else if (party.mode() == PartyMode.RACE) {
            // Everyone still in has completed every puzzle: the last of those solves.
            finishedAt = jdbc.sql("""
                            SELECT CASE WHEN bool_and(done.count = :puzzles) THEN max(done.last) END
                            FROM party_members m
                            LEFT JOIN LATERAL (SELECT count(*) AS count, max(a.completed_at) AS last FROM attempts a
                                               WHERE a.party_id = m.party_id AND a.player_id = m.player_id
                                                 AND a.completed_at IS NOT NULL) done ON true
                            WHERE m.party_id = :party AND m.left_at IS NULL
                            """)
                    .param("puzzles", puzzles(party.id()).size())
                    .param("party", party.id())
                    .query((rs, i) -> instant(rs, 1)).optional().orElse(null);
        } else {
            finishedAt = jdbc.sql("""
                            SELECT CASE WHEN bool_and(completed_at IS NOT NULL) THEN max(completed_at) END
                            FROM coop_boards WHERE party_id = :party
                            """)
                    .param("party", party.id())
                    .query((rs, i) -> instant(rs, 1)).optional().orElse(null);
        }
        if (finishedAt == null) {
            return party;
        }
        if (setStatus(party.id(), PartyStatus.RUNNING, PartyStatus.FINISHED, finishedAt)) {
            jdbc.sql("DELETE FROM attempts WHERE party_id = :party AND completed_at IS NULL").param("party", party.id()).update();
        }
        return find(party.code()).orElseThrow();
    }

    /** @return false if the party wasn't in {@code from} any more, which changes nothing */
    private boolean setStatus(long partyId, PartyStatus from, PartyStatus to, Instant finishedAt) {
        return jdbc.sql("UPDATE parties SET status = :to, finished_at = :finishedAt WHERE id = :id AND status = :from")
                .param("to", to.name())
                .param("from", from.name())
                .param("finishedAt", finishedAt == null ? null : at(finishedAt))
                .param("id", partyId)
                .update() > 0;
    }

    // --- Race standings --------------------------------------------------------------------------

    /** One of a member's race attempts. */
    record AttemptRow(int position, Instant completedAt, long elapsedMs, long penaltyMs, int mistakes, int hintsUsed) {
    }

    private Map<Long, List<AttemptRow>> raceAttempts(long partyId) {
        Map<Long, List<AttemptRow>> byPlayer = new HashMap<>();
        jdbc.sql("""
                        SELECT a.player_id, pp.position, a.completed_at, COALESCE(a.elapsed_ms, 0) AS elapsed_ms,
                               a.penalty_ms, a.mistakes, a.hints_used
                        FROM attempts a
                        JOIN party_puzzles pp ON pp.party_id = a.party_id AND pp.puzzle_id = a.puzzle_id
                        WHERE a.party_id = :party
                        ORDER BY pp.position
                        """)
                .param("party", partyId)
                .query((rs, i) -> {
                    byPlayer.computeIfAbsent(rs.getLong("player_id"), k -> new ArrayList<>()).add(new AttemptRow(
                            rs.getInt("position"), instant(rs, "completed_at"), rs.getLong("elapsed_ms"),
                            rs.getLong("penalty_ms"), rs.getInt("mistakes"), rs.getInt("hints_used")));
                    return null;
                })
                .list();
        return byPlayer;
    }

    private Member raceMember(Party party, MemberRow row, Player viewer, List<PartyPuzzleRow> puzzles,
                              List<AttemptRow> attempts, Instant now) {
        List<AttemptRow> solved = attempts.stream().filter(a -> a.completedAt() != null).toList();
        List<Split> splits = solved.stream().map(a -> new Split(a.position(), a.elapsedMs(), a.penaltyMs())).toList();
        long penaltyMs = solved.stream().mapToLong(AttemptRow::penaltyMs).sum();
        // Hints count as soon as they're taken; mistakes only once the puzzle's solved.
        int hintsUsed = attempts.stream().mapToInt(AttemptRow::hintsUsed).sum();
        int mistakes = solved.stream().mapToInt(AttemptRow::mistakes).sum();
        boolean finished = !puzzles.isEmpty() && solved.size() == puzzles.size();
        Instant finishedAt = finished ? solved.getLast().completedAt() : null;
        Long totalMs = finished ? solved.stream().mapToLong(a -> a.elapsedMs() + a.penaltyMs()).sum() : null;

        Integer filledPercent = null;
        if (finished) {
            filledPercent = 100;
        } else if (party.started(now)) {
            int current = solved.size() + 1;
            int filled = row.progressPosition() != null && row.progressPosition() == current && row.progressFilled() != null
                    ? row.progressFilled() : 0;
            int empty = puzzles.get(current - 1).emptyCells();
            filledPercent = empty == 0 ? 0 : Math.min(100, filled * 100 / empty);
        }
        boolean away = party.status() == PartyStatus.RUNNING && party.started(now) && !finished && row.leftAt() == null
                && now.isAfter(party.startsAt().plus(AWAY_AFTER))
                && (row.progressAt() == null || row.progressAt().plus(AWAY_AFTER).isBefore(now));
        return member(party, row, viewer, solved.size(), filledPercent, away, finishedAt, totalMs, penaltyMs,
                mistakes, hintsUsed, splits, null);
    }

    private Member member(Party party, MemberRow row, Player viewer, int solved, Integer filledPercent, boolean away,
                          Instant finishedAt, Long totalMs, long penaltyMs, int mistakes, int hintsUsed,
                          List<Split> splits, Integer placed) {
        boolean you = row.playerId() == viewer.getId();
        Long profileId = ProfileVisibility.fromId(row.profileVisibility()).visibleTo(you, row.friend()) ? row.playerId() : null;
        Long requestId = viewer.isGoogle() && !you ? row.playerId() : null;
        return new Member(row.displayName(), profileId, requestId, row.friend(), you,
                Objects.equals(party.hostId(), row.playerId()), solved, filledPercent, away, row.leftAt() != null,
                null, finishedAt, totalMs, penaltyMs, mistakes, hintsUsed, splits, placed);
    }

    /**
     * Finishers by total time (ranked), then those still going by how far they've gotten, then those
     * who left.
     */
    private static List<Member> ranked(List<Member> members) {
        List<Member> sorted = members.stream()
                .sorted(Comparator.comparing((Member m) -> m.left())
                        .thenComparing(m -> m.totalMs() == null)
                        .thenComparing(m -> m.totalMs() == null ? 0 : m.totalMs())
                        .thenComparing(Comparator.comparingInt(Member::solved).reversed())
                        .thenComparing(m -> m.filledPercent() == null ? 0 : -m.filledPercent()))
                .toList();
        List<Member> ranked = new ArrayList<>();
        int rank = 0;
        Long previous = null;
        for (int i = 0; i < sorted.size(); i++) {
            Member m = sorted.get(i);
            if (m.totalMs() != null && !m.left()) {
                if (!m.totalMs().equals(previous)) {
                    rank = i + 1;
                }
                previous = m.totalMs();
                m = new Member(m.displayName(), m.profileId(), m.playerId(), m.friend(), m.you(), m.host(), m.solved(),
                        m.filledPercent(), m.away(), m.left(), rank, m.finishedAt(), m.totalMs(), m.penaltyMs(),
                        m.mistakes(), m.hintsUsed(), m.splits(), m.placed());
            }
            ranked.add(m);
        }
        return ranked;
    }

    // --- Co-op (V25) -----------------------------------------------------------------------------

    /** Most digits placed first, those who left last. */
    private static List<Member> byPlaced(List<Member> members) {
        return members.stream()
                .sorted(Comparator.comparing(Member::left).thenComparing(Comparator.comparing(
                        (Member m) -> m.placed() == null ? 0 : m.placed()).reversed()))
                .toList();
    }

    /** A shared board's row. */
    /** A co-op board; {@code notes} as stored (see {@link CoopNotes}), null until first changed. */
    record CoopBoardRow(int position, String board, int version, Instant completedAt, String notes, int notesVersion) {

        static CoopBoardRow of(ResultSet rs, int row) throws SQLException {
            return new CoopBoardRow(rs.getInt("position"), rs.getString("board"), rs.getInt("version"),
                    instant(rs, "completed_at"), rs.getString("notes"), rs.getInt("notes_version"));
        }

        /** As players see it: with the team's notes when the party shares them. */
        CoopBoard response(boolean sharedNotes) {
            int[] values = Grids.toCells(board);
            return new CoopBoard(position, values, version, completedAt,
                    sharedNotes ? CoopNotes.parse(notes, values.length) : null, notesVersion);
        }
    }

    List<CoopBoardRow> coopBoards(long partyId) {
        return jdbc.sql("""
                        SELECT position, board, version, completed_at, notes, notes_version
                        FROM coop_boards WHERE party_id = :party ORDER BY position
                        """)
                .param("party", partyId)
                .query(CoopBoardRow::of)
                .list();
    }

    /** The board being played: the first one not filled yet, or the last once all are. */
    private static CoopBoard openBoard(List<CoopBoardRow> boards, boolean sharedNotes) {
        if (boards.isEmpty()) {
            return null;
        }
        CoopBoardRow open = boards.stream().filter(b -> b.completedAt() == null).findFirst().orElse(boards.getLast());
        return open.response(sharedNotes);
    }

    /** Each member's correct digits placed and mistakes, by player. */
    private Map<Long, int[]> coopMoves(long partyId) {
        Map<Long, int[]> byPlayer = new HashMap<>();
        jdbc.sql("""
                        SELECT player_id, count(*) FILTER (WHERE correct) AS placed, count(*) FILTER (WHERE NOT correct) AS wrong
                        FROM coop_moves WHERE party_id = :party GROUP BY player_id
                        """)
                .param("party", partyId)
                .query((rs, i) -> byPlayer.put(rs.getLong("player_id"), new int[]{rs.getInt("placed"), rs.getInt("wrong")}))
                .list();
        return byPlayer;
    }

    private Member coopMember(Party party, MemberRow row, Player viewer, int[] moves) {
        int mistakes = moves[1];
        return member(party, row, viewer, 0, null, false, null, null, Penalties.mistakes(mistakes), mistakes, 0,
                List.of(), moves[0]);
    }

    /** From the start to the last board filled, plus each member's penalties for their mistakes. */
    private static Long teamMs(Party party, List<CoopBoardRow> boards, List<Member> members) {
        Instant last = boards.stream().map(CoopBoardRow::completedAt).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
        if (last == null || boards.stream().anyMatch(b -> b.completedAt() == null)) {
            return null;
        }
        return Duration.between(party.startsAt(), last).toMillis() + members.stream().mapToLong(Member::penaltyMs).sum();
    }

    // --- Rows ------------------------------------------------------------------------------------

    /** A member, with what the viewer needs to know about them. */
    record MemberRow(long playerId, String displayName, String profileVisibility, boolean friend, Instant joinedAt,
                     Instant leftAt, Integer progressPosition, Integer progressFilled, Instant progressAt) {
    }

    List<MemberRow> members(long partyId, long viewerId) {
        return jdbc.sql("""
                        SELECT m.player_id, p.display_name, p.profile_visibility,
                               m.player_id IN (SELECT friend_id FROM friendships WHERE player_id = :viewer) AS friend,
                               m.joined_at, m.left_at, m.progress_position, m.progress_filled, m.progress_at
                        FROM party_members m
                        JOIN players p ON p.id = m.player_id
                        WHERE m.party_id = :party
                        ORDER BY m.joined_at, m.player_id
                        """)
                .param("party", partyId)
                .param("viewer", viewerId)
                .query(PartyService::toMemberRow)
                .list();
    }

    Optional<MemberRow> memberRow(long partyId, long playerId) {
        return members(partyId, playerId).stream().filter(m -> m.playerId() == playerId).findFirst();
    }

    private static MemberRow toMemberRow(ResultSet rs, int row) throws SQLException {
        return new MemberRow(rs.getLong("player_id"), rs.getString("display_name"), rs.getString("profile_visibility"),
                rs.getBoolean("friend"), instant(rs, "joined_at"), instant(rs, "left_at"),
                rs.getObject("progress_position", Integer.class), rs.getObject("progress_filled", Integer.class),
                instant(rs, "progress_at"));
    }

    List<PartyPuzzleRow> puzzles(long partyId) {
        return jdbc.sql("""
                        SELECT pp.position, pp.difficulty, pp.puzzle_id, p.share_code,
                               COALESCE(p.size * p.size - p.clue_count, 0) AS empty_cells
                        FROM party_puzzles pp
                        LEFT JOIN puzzles p ON p.id = pp.puzzle_id
                        WHERE pp.party_id = :party
                        ORDER BY pp.position
                        """)
                .param("party", partyId)
                .query((rs, i) -> new PartyPuzzleRow(rs.getInt("position"), Difficulty.valueOf(rs.getString("difficulty")),
                        (Long) rs.getObject("puzzle_id", Long.class), rs.getString("share_code"), rs.getInt("empty_cells")))
                .list();
    }

    Optional<Party> find(String code) {
        return jdbc.sql("SELECT * FROM parties WHERE code = :code")
                .param("code", ShareCodeGenerator.normalize(code))
                .query(PartyService::party)
                .optional();
    }

    /** The party, row-locked until the transaction ends, so changes to it happen one at a time. */
    Party lock(String code) {
        return jdbc.sql("SELECT * FROM parties WHERE code = :code FOR UPDATE")
                .param("code", ShareCodeGenerator.normalize(code))
                .query(PartyService::party)
                .optional()
                .orElseThrow(() -> new PartyNotFoundException(code));
    }

    private static Party party(ResultSet rs, int row) throws SQLException {
        return new Party(rs.getLong("id"), rs.getString("code"), PartyMode.valueOf(rs.getString("mode")),
                (Long) rs.getObject("host_id", Long.class), PartyStatus.valueOf(rs.getString("status")),
                instant(rs, "created_at"), instant(rs, "starts_at"), instant(rs, "finished_at"),
                (Long) rs.getObject("rematch_id", Long.class), rs.getBoolean("shared_notes"));
    }

    private void addMember(long partyId, long playerId, Instant now) {
        jdbc.sql("INSERT INTO party_members (party_id, player_id, joined_at) VALUES (:party, :player, :now)")
                .param("party", partyId).param("player", playerId).param("now", at(now)).update();
    }

    static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    private static Instant instant(ResultSet rs, int column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    static OffsetDateTime at(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

}
