package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.TooEarlyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopPuzzle;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.MoveResult;
import dev.noahheller.pidoku.pidokuapi.party.PartyService.CoopBoardRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyService.Party;
import dev.noahheller.pidoku.pidokuapi.party.PartyService.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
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
 * A co-op party: everyone fills the same boards (V24), one puzzle after another. Each digit is
 * checked against the solution here. A correct one fills the cell for everyone, credited to whoever
 * placed it first; a wrong one is only that player's mistake, never shown to the others. So a
 * filled cell is final, and two players placing at once can't conflict. Notes stay on each
 * player's own device.
 *
 * <p>Co-op makes no attempts: it stays off leaderboards, streaks and history.
 */
@Service
public class CoopService {

    private final PartyService parties;
    private final PuzzleRepository puzzles;
    private final JdbcClient jdbc;
    private final Clock clock;

    public CoopService(PartyService parties, PuzzleRepository puzzles, JdbcClient jdbc, Clock clock) {
        this.parties = parties;
        this.puzzles = puzzles;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * One of the party's puzzles with its shared board, for a member once the party has started.
     * The solution comes too, so their game can show a wrong digit straight away.
     *
     * @throws TooEarlyException      before the party's start
     * @throws NotAllowedException    if the player isn't playing in it
     * @throws PartyConflictException if it isn't a co-op party that has started
     * @throws InvalidPartyException  if the party has no puzzle at that position
     */
    @Transactional
    public CoopPuzzle puzzle(Player player, String code, int position) {
        Party party = playing(player, code, false);
        PartyPuzzleRow row = row(party, position);
        Puzzle puzzle = puzzles.findById(row.puzzleId()).orElseThrow();
        PuzzleResponse full = PuzzleResponse.from(puzzle);
        PuzzleResponse shown = party.status() == PartyStatus.FINISHED ? full
                : new PuzzleResponse(full.id(), null, full.difficulty(), full.size(), full.givens(), full.solution(),
                full.clueCount(), full.score(), full.dependency(), full.hardestStrategy(), null);
        List<CoopBoardRow> boards = parties.coopBoards(party.id());
        CoopBoardRow board = boards.get(position - 1);
        Instant startedAt = position == 1 ? party.startsAt() : boards.get(position - 2).completedAt();
        if (startedAt == null) {
            throw new PartyConflictException("Fill board " + (position - 1) + " first.");
        }
        return new CoopPuzzle(position, parties.puzzles(party.id()).size(), shown,
                new CoopBoard(position, Grids.toCells(board.board()), board.version(), board.completedAt()), startedAt);
    }

    /**
     * Places a digit on the shared board. A correct digit in an empty cell fills it for everyone;
     * the board is done once every cell is filled, which opens the next. A wrong one counts as the
     * player's mistake and changes nothing else. A correct one in a cell someone filled already
     * (they got there first) changes nothing.
     *
     * @param cell  row-major index
     * @param digit 1 to 9
     * @throws PartyConflictException if the board is already done, or a board before it isn't
     * @throws InvalidPartyException  for a cell or digit that isn't on the board
     */
    @Transactional
    public MoveResult move(Player player, String code, int position, int cell, int digit) {
        Party party = playing(player, code, true);
        PartyPuzzleRow row = row(party, position);
        Puzzle puzzle = puzzles.findById(row.puzzleId()).orElseThrow();
        int[] solution = Grids.toCells(puzzle.getSolution());
        if (cell < 0 || cell >= solution.length || digit < 1 || digit > puzzle.getSize()) {
            throw new InvalidPartyException("That isn't a cell and digit on this board.");
        }
        // One move at a time per board: each sees the board as the one before left it.
        CoopBoardRow board = jdbc.sql("""
                        SELECT position, board, version, completed_at FROM coop_boards
                        WHERE party_id = :party AND position = :position FOR UPDATE
                        """)
                .param("party", party.id())
                .param("position", position)
                .query((rs, i) -> new CoopBoardRow(rs.getInt("position"), rs.getString("board"), rs.getInt("version"),
                        PartyService.instant(rs, "completed_at")))
                .single();
        if (board.completedAt() != null) {
            throw new PartyConflictException("This board is already filled.");
        }
        if (position > 1 && parties.coopBoards(party.id()).get(position - 2).completedAt() == null) {
            throw new PartyConflictException("Fill board " + (position - 1) + " first.");
        }
        Instant now = clock.instant();
        char[] values = board.board().toCharArray();
        boolean correct = solution[cell] == digit;
        boolean fills = correct && values[cell] == '0';
        if (correct && !fills) {
            return result(position, values, board.version(), null, true, player, party);
        }
        jdbc.sql("""
                        INSERT INTO coop_moves (party_id, position, player_id, cell, digit, correct, created_at)
                        VALUES (:party, :position, :player, :cell, :digit, :correct, :now)
                        """)
                .param("party", party.id())
                .param("position", position)
                .param("player", player.getId())
                .param("cell", cell)
                .param("digit", digit)
                .param("correct", correct)
                .param("now", PartyService.at(now))
                .update();
        if (!fills) {
            return result(position, values, board.version(), null, false, player, party);
        }
        values[cell] = (char) ('0' + digit);
        String filled = new String(values);
        Instant completedAt = filled.indexOf('0') < 0 ? now : null;
        jdbc.sql("""
                        UPDATE coop_boards SET board = :board, version = version + 1, completed_at = :completedAt
                        WHERE party_id = :party AND position = :position
                        """)
                .param("board", filled)
                .param("completedAt", completedAt == null ? null : PartyService.at(completedAt))
                .param("party", party.id())
                .param("position", position)
                .update();
        if (completedAt != null) {
            parties.settle(party);
        }
        return result(position, values, board.version() + 1, completedAt, true, player, party);
    }

    private MoveResult result(int position, char[] values, int version, Instant completedAt, boolean correct,
                              Player player, Party party) {
        int mistakes = jdbc.sql("""
                        SELECT count(*) FROM coop_moves WHERE party_id = :party AND player_id = :player AND NOT correct
                        """)
                .param("party", party.id())
                .param("player", player.getId())
                .query(Integer.class).single();
        return new MoveResult(correct, new CoopBoard(position, Grids.toCells(new String(values)), version, completedAt), mistakes);
    }

    private PartyPuzzleRow row(Party party, int position) {
        List<PartyPuzzleRow> rows = parties.puzzles(party.id());
        if (position < 1 || position > rows.size()) {
            throw new InvalidPartyException("This party has " + rows.size() + " puzzle" + (rows.size() == 1 ? "" : "s") + ".");
        }
        return rows.get(position - 1);
    }

    /**
     * The party, if it's a co-op party the player may play now.
     *
     * @param toMove for placing a digit, which needs it still running; looking is allowed after
     */
    private Party playing(Player player, String code, boolean toMove) {
        Party party = parties.settle(parties.find(code).orElseThrow(() -> new PartyExceptions.PartyNotFoundException(code)));
        if (party.mode() != PartyMode.COOP) {
            throw new PartyConflictException("This party isn't co-op.");
        }
        boolean over = party.status() == PartyStatus.FINISHED;
        if (party.status() != PartyStatus.RUNNING && !(over && !toMove)) {
            throw new PartyConflictException(over ? "This party is over." : "This party hasn't started.");
        }
        if (!party.started(clock.instant())) {
            throw new TooEarlyException(party.startsAt());
        }
        boolean in = parties.memberRow(party.id(), player.getId()).map(m -> m.leftAt() == null).orElse(false);
        if (!in) {
            throw new NotAllowedException("You aren't playing in this party.");
        }
        return party;
    }
}
