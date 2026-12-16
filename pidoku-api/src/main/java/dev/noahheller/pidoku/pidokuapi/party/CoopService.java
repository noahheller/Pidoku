package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyController.NoteChange;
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
import dev.noahheller.pidokuengine.PidokuRules;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * A co-op party: everyone fills the same boards (V25), one puzzle after another. Each digit is
 * checked against the solution here. A correct one fills the cell for everyone, credited to whoever
 * placed it first; a wrong one is only that player's mistake, never shown to the others. So a
 * filled cell is final, and two players placing at once can't conflict. Notes stay on each
 * player's own device, unless the host chose to share them (V27): then each board has one set of
 * notes for the team, changed a cell at a time ({@link #notes}) and cleared as digits fill cells,
 * as the game clears a player's own.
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
        return new CoopPuzzle(position, parties.puzzles(party.id()).size(), shown, board.response(party.sharedNotes()), startedAt);
    }

    /**
     * Places a digit on the shared board. A correct digit in an empty cell fills it for everyone;
     * the board is done once every cell is filled, which opens the next. A wrong one counts as the
     * player's mistake and changes nothing else. A correct one in a cell someone filled already
     * (they got there first) changes nothing.
     *
     * @param cell  row-major index
     * @param digit a Pidoku digit (1 to 6 or 9 on a 9x9 board)
     * @throws PartyConflictException if the board is already done, or a board before it isn't
     * @throws InvalidPartyException  for a cell or digit that isn't on the board
     */
    @Transactional
    public MoveResult move(Player player, String code, int position, int cell, int digit) {
        Party party = playing(player, code, true);
        PartyPuzzleRow row = row(party, position);
        Puzzle puzzle = puzzles.findById(row.puzzleId()).orElseThrow();
        int[] solution = Grids.toCells(puzzle.getSolution());
        // A Pidoku digit only: 7 and 8 are never on a 9x9 board, so they'd only ever count as mistakes.
        if (cell < 0 || cell >= solution.length || digit < 1 || !new PidokuRules(puzzle.getSize()).isPlayableValue(digit)) {
            throw new InvalidPartyException("That isn't a cell and digit on this board.");
        }
        CoopBoardRow board = lockBoard(party, position);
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
            return result(board, true, player, party);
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
            return result(board, false, player, party);
        }
        values[cell] = (char) ('0' + digit);
        String filled = new String(values);
        Instant completedAt = filled.indexOf('0') < 0 ? now : null;
        // Shared notes are cleared as the digit clears them in each player's game.
        String notes = board.notes();
        int notesVersion = board.notesVersion();
        if (party.sharedNotes() && notes != null) {
            int[] cells = Grids.toCells(filled);
            int[] marks = CoopNotes.parse(notes, cells.length);
            CoopNotes.clearForFill(new PidokuRules(puzzle.getSize()), cells, marks, cell, digit);
            String cleared = CoopNotes.format(marks);
            if (!cleared.equals(notes)) {
                notes = cleared;
                notesVersion++;
            }
        }
        jdbc.sql("""
                        UPDATE coop_boards SET board = :board, version = version + 1, completed_at = :completedAt,
                                               notes = :notes, notes_version = :notesVersion
                        WHERE party_id = :party AND position = :position
                        """)
                .param("board", filled)
                .param("completedAt", completedAt == null ? null : PartyService.at(completedAt))
                .param("notes", notes)
                .param("notesVersion", notesVersion)
                .param("party", party.id())
                .param("position", position)
                .update();
        if (completedAt != null) {
            parties.settle(party);
        }
        return result(new CoopBoardRow(position, filled, board.version() + 1, completedAt, notes, notesVersion),
                true, player, party);
    }

    /**
     * Changes the board's shared notes, for a party that shares them. Each change adds and removes
     * digits in one cell, so changes from players editing at once all count, whatever their order.
     * Notes in filled cells, and changes to a board already done, are left out.
     *
     * @return the board with the notes as they are now
     * @throws PartyConflictException if the party doesn't share notes, or a board before it isn't done
     * @throws InvalidPartyException  for a cell or digit that isn't on the board, or a cell twice
     */
    @Transactional
    public CoopBoard notes(Player player, String code, int position, List<NoteChange> changes) {
        Party party = playing(player, code, true);
        if (!party.sharedNotes()) {
            throw new PartyConflictException("This party's notes aren't shared.");
        }
        PartyPuzzleRow row = row(party, position);
        Puzzle puzzle = puzzles.findById(row.puzzleId()).orElseThrow();
        int cells = puzzle.getSize() * puzzle.getSize();
        int digits = CoopNotes.digitsMask(new PidokuRules(puzzle.getSize()));
        if (changes == null || changes.size() > cells) {
            throw new InvalidPartyException("Send one change for each cell, at most " + cells + ".");
        }
        Set<Integer> seen = new HashSet<>();
        for (NoteChange change : changes) {
            if (change == null || change.cell() < 0 || change.cell() >= cells || !seen.add(change.cell())
                    || ((change.add() | change.remove()) & ~digits) != 0) {
                throw new InvalidPartyException("That isn't a cell and digits on this board.");
            }
        }
        CoopBoardRow board = lockBoard(party, position);
        if (position > 1 && parties.coopBoards(party.id()).get(position - 2).completedAt() == null) {
            throw new PartyConflictException("Fill board " + (position - 1) + " first.");
        }
        if (board.completedAt() != null) {
            return board.response(true);
        }
        int[] values = Grids.toCells(board.board());
        int[] notes = CoopNotes.parse(board.notes(), cells);
        boolean changed = false;
        for (NoteChange change : changes) {
            int i = change.cell();
            if (values[i] != 0) {
                continue;
            }
            int next = (notes[i] | change.add()) & ~change.remove();
            changed |= next != notes[i];
            notes[i] = next;
        }
        if (!changed) {
            return board.response(true);
        }
        String stored = CoopNotes.format(notes);
        jdbc.sql("""
                        UPDATE coop_boards SET notes = :notes, notes_version = notes_version + 1
                        WHERE party_id = :party AND position = :position
                        """)
                .param("notes", stored)
                .param("party", party.id())
                .param("position", position)
                .update();
        return new CoopBoardRow(position, board.board(), board.version(), null, stored, board.notesVersion() + 1).response(true);
    }

    /** The board, row-locked: one change at a time per board, each seeing it as the one before left it. */
    private CoopBoardRow lockBoard(Party party, int position) {
        return jdbc.sql("""
                        SELECT position, board, version, completed_at, notes, notes_version FROM coop_boards
                        WHERE party_id = :party AND position = :position FOR UPDATE
                        """)
                .param("party", party.id())
                .param("position", position)
                .query(CoopBoardRow::of)
                .single();
    }

    private MoveResult result(CoopBoardRow board, boolean correct, Player player, Party party) {
        int mistakes = jdbc.sql("""
                        SELECT count(*) FROM coop_moves WHERE party_id = :party AND player_id = :player AND NOT correct
                        """)
                .param("party", party.id())
                .param("player", player.getId())
                .query(Integer.class).single();
        return new MoveResult(correct, board.response(party.sharedNotes()), mistakes);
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
