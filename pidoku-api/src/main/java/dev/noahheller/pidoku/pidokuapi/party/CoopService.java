package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.party.CoopRepository.CoopBoardRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyController.NoteChange;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.InvalidPartyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.NotAllowedException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.PartyConflictException;
import dev.noahheller.pidoku.pidokuapi.party.PartyExceptions.TooEarlyException;
import dev.noahheller.pidoku.pidokuapi.party.PartyRepository.PartyPuzzleRow;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopPuzzle;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.MoveResult;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleResponse;
import dev.noahheller.pidokuengine.PidokuRules;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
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

    private final PartyService partyService;
    private final PartyRepository parties;
    private final CoopRepository coop;
    private final PuzzleRepository puzzles;
    private final Clock clock;

    public CoopService(PartyService partyService, PartyRepository parties, CoopRepository coop, PuzzleRepository puzzles,
                       Clock clock) {
        this.partyService = partyService;
        this.parties = parties;
        this.coop = coop;
        this.puzzles = puzzles;
        this.clock = clock;
    }

    /**
     * One of the party's puzzles with its shared board, for a member once the party has started.
     * The solution comes too, so their game can show a wrong digit right away.
     *
     * @throws TooEarlyException      before the party's start
     * @throws NotAllowedException    if the player isn't playing in it
     * @throws PartyConflictException if it isn't a co-op party that has started
     * @throws InvalidPartyException  if the party has no puzzle at that position
     */
    @Transactional
    public CoopPuzzle puzzle(Player player, String code, int position) {
        Party party = playing(player, code, false);
        List<PartyPuzzleRow> rows = parties.puzzles(party.id());
        PuzzleResponse full = PuzzleResponse.from(puzzle(PartyService.puzzleAt(rows, position)));
        PuzzleResponse shown = party.status() == PartyStatus.FINISHED ? full : full.withoutShareCode();
        Instant startedAt = requireOpen(party, position);
        CoopBoard board = coop.board(party.id(), position).response(party.sharedNotes());
        return new CoopPuzzle(position, rows.size(), shown, board, startedAt);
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
        Puzzle puzzle = puzzle(party, position);
        PidokuRules rules = new PidokuRules(puzzle.getSize());
        int[] solution = Grids.toCells(puzzle.getSolution());
        // A Pidoku digit only: 7 and 8 are never on a 9x9 board, so they'd only ever count as mistakes.
        if (cell < 0 || cell >= solution.length || digit < 1 || !rules.isPlayableValue(digit)) {
            throw new InvalidPartyException("That isn't a cell and digit on this board.");
        }
        CoopBoardRow board = coop.lockBoard(party.id(), position);
        if (board.completedAt() != null) {
            throw new PartyConflictException("This board is already filled.");
        }
        requireOpen(party, position);
        boolean correct = solution[cell] == digit;
        if (correct && board.board().charAt(cell) != '0') {
            return result(player, party, board, true);
        }
        Instant now = clock.instant();
        coop.insertMove(party.id(), position, player.getId(), cell, digit, correct, now);
        if (!correct) {
            return result(player, party, board, false);
        }
        CoopBoardRow filled = fill(board, rules, cell, digit, party.sharedNotes(), now);
        coop.updateBoard(party.id(), filled);
        if (filled.completedAt() != null) {
            partyService.settle(party);
        }
        return result(player, party, filled, true);
    }

    /** The board with a correct digit in an empty cell, done if that was the last one. */
    private static CoopBoardRow fill(CoopBoardRow board, PidokuRules rules, int cell, int digit, boolean sharedNotes, Instant now) {
        StringBuilder cells = new StringBuilder(board.board());
        cells.setCharAt(cell, (char) ('0' + digit));
        String filled = cells.toString();
        Instant completedAt = filled.indexOf('0') < 0 ? now : null;
        // Shared notes are cleared as the digit clears them in each player's game.
        String notes = board.notes();
        if (sharedNotes && notes != null) {
            int[] masks = NoteMasks.decode(notes);
            CoopNotes.clearForFill(rules, Grids.toCells(filled), masks, cell, digit);
            notes = NoteMasks.encode(masks);
        }
        int notesVersion = Objects.equals(notes, board.notes()) ? board.notesVersion() : board.notesVersion() + 1;
        return new CoopBoardRow(board.position(), filled, board.version() + 1, completedAt, notes, notesVersion);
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
        Puzzle puzzle = puzzle(party, position);
        int cells = puzzle.getSize() * puzzle.getSize();
        int digits = NoteMasks.allDigits(new PidokuRules(puzzle.getSize()));
        validate(changes, cells, digits);
        CoopBoardRow board = coop.lockBoard(party.id(), position);
        requireOpen(party, position);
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
        CoopBoardRow edited = new CoopBoardRow(position, board.board(), board.version(), null, NoteMasks.encode(notes),
                board.notesVersion() + 1);
        coop.updateBoard(party.id(), edited);
        return edited.response(true);
    }

    /** @throws InvalidPartyException for a cell or digit that isn't on the board, or a cell twice */
    private static void validate(List<NoteChange> changes, int cells, int digits) {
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
    }

    private MoveResult result(Player player, Party party, CoopBoardRow board, boolean correct) {
        return new MoveResult(correct, board.response(party.sharedNotes()), coop.countMistakes(party.id(), player.getId()));
    }

    /** @throws InvalidPartyException if the party has no puzzle at this position */
    private Puzzle puzzle(Party party, int position) {
        return puzzle(PartyService.puzzleAt(parties.puzzles(party.id()), position));
    }

    private Puzzle puzzle(PartyPuzzleRow row) {
        return puzzles.findById(row.puzzleId()).orElseThrow();
    }

    /**
     * Boards are filled in order: each opens once the one before is done.
     *
     * @return when this one opened: the party's start, or when the board before was filled
     * @throws PartyConflictException if the board before isn't filled yet
     */
    private Instant requireOpen(Party party, int position) {
        if (position == 1) {
            return party.startsAt();
        }
        Instant filledAt = coop.board(party.id(), position - 1).completedAt();
        if (filledAt == null) {
            throw new PartyConflictException("Fill board " + (position - 1) + " first.");
        }
        return filledAt;
    }

    /**
     * The party, if it's a co-op party the player may play now.
     *
     * @param toMove for placing a digit, which needs it still running; looking is allowed after
     */
    private Party playing(Player player, String code, boolean toMove) {
        Party party = partyService.current(code);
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
        if (!parties.isPlaying(party.id(), player.getId())) {
            throw new NotAllowedException("You aren't playing in this party.");
        }
        return party;
    }
}
