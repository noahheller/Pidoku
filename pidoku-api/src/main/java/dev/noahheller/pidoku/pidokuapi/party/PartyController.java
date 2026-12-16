package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.Allowance;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopPuzzle;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.MoveResult;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyPuzzle;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.PartyState;
import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Parties: races and co-op among friends (see {@link PartyService}). Every endpoint needs a
 * Firebase ID token (see SecurityConfig). Nothing here is cached: Spring Security's default
 * {@code Cache-Control: no-store} keeps polls off the CDN.
 */
@RestController
@RequestMapping("/api/parties")
public class PartyController {

    private final PartyService partyService;
    private final RaceService raceService;
    private final CoopService coopService;
    private final PlayerService playerService;

    public PartyController(PartyService partyService, RaceService raceService, CoopService coopService,
                           PlayerService playerService) {
        this.partyService = partyService;
        this.raceService = raceService;
        this.coopService = coopService;
        this.playerService = playerService;
    }

    /** How many more parties the player may host this week. */
    @GetMapping("/allowance")
    public Allowance allowance(@AuthenticationPrincipal Jwt token) {
        return partyService.allowance(playerService.forToken(token));
    }

    /**
     * @param mode         {@code race} or {@code coop}
     * @param difficulties the puzzles' difficulties, in order, e.g. {@code ["easy", "hard"]}
     * @param sharedNotes  co-op: the team shares one set of notes; off when left out, and always in a race
     */
    public record CreateRequest(PartyMode mode, List<Difficulty> difficulties, Boolean sharedNotes) {

        boolean notesShared() {
            return Boolean.TRUE.equals(sharedNotes);
        }
    }

    /**
     * Opens a party with the player as host. 201; 403 without a Google sign-in; 400 for no
     * puzzles or too many; 429 with {@code nextPartyAt} once this week's are used.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PartyState create(@AuthenticationPrincipal Jwt token, @RequestBody CreateRequest request) {
        return partyService.create(playerService.forToken(token), request.mode(), request.difficulties(), request.notesShared());
    }

    /**
     * Changes a lobby's mode and puzzles (host only), with the same body as creating one. 403 for
     * anyone else; 409 once it has started or closed; 400 for no puzzles or too many.
     */
    @PutMapping("/{code}/settings")
    public PartyState settings(@AuthenticationPrincipal Jwt token, @PathVariable String code,
                               @RequestBody CreateRequest request) {
        return partyService.settings(playerService.forToken(token), code, request.mode(), request.difficulties(),
                request.notesShared());
    }

    /**
     * Opens a rematch of a finished party (host only): a new lobby with the same settings, which the
     * finished party's {@code rematchCode} then names. Asking again answers with the same one while
     * it's open. 403 for anyone else; 409 unless the party has finished; 429 with
     * {@code nextPartyAt} once the host's parties for the week are used.
     */
    @PostMapping("/{code}/rematch")
    public PartyState rematch(@AuthenticationPrincipal Jwt token, @PathVariable String code) {
        return partyService.rematch(playerService.forToken(token), code);
    }

    /** The party as the player sees it: polled by everyone in it. 404 for an unknown code. */
    @GetMapping("/{code}")
    public PartyState state(@AuthenticationPrincipal Jwt token, @PathVariable String code) {
        return partyService.state(playerService.forToken(token), code);
    }

    /** Joins the party's lobby. 409 once it has started or closed, or when it's full. */
    @PostMapping("/{code}/join")
    public PartyState join(@AuthenticationPrincipal Jwt token, @PathVariable String code) {
        return partyService.join(playerService.forToken(token), code);
    }

    /** Leaves the party; once it has started, that's giving up. 204. */
    @PostMapping("/{code}/leave")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leave(@AuthenticationPrincipal Jwt token, @PathVariable String code) {
        partyService.leave(playerService.forToken(token), code);
    }

    /**
     * Starts the party (host only): its boards show {@link PartyService#COUNTDOWN} from now. 403 for
     * anyone else; 409 unless it's a lobby with two players or more; 429 once the host's parties
     * for the week are used; 503 if the pool has no puzzle to give them.
     */
    @PostMapping("/{code}/start")
    public PartyState start(@AuthenticationPrincipal Jwt token, @PathVariable String code) {
        return partyService.start(playerService.forToken(token), code);
    }

    /**
     * One of a race's puzzles, with the member's attempt at it (1 is the first). 425 with
     * {@code startsAt} before the start; 409 until the one before is solved; 403 if not racing.
     */
    @GetMapping("/{code}/puzzles/{position}")
    public PartyPuzzle racePuzzle(@AuthenticationPrincipal Jwt token, @PathVariable String code, @PathVariable int position) {
        return raceService.puzzle(playerService.forToken(token), code, position);
    }

    /**
     * @param position the puzzle the racer is on
     * @param filled   how many of its empty cells they've filled correctly
     */
    public record ProgressRequest(int position, int filled) {
    }

    /** A racer's progress, for the others' bars; answers with the party, so it doubles as their poll. */
    @PutMapping("/{code}/progress")
    public PartyState progress(@AuthenticationPrincipal Jwt token, @PathVariable String code,
                               @RequestBody ProgressRequest request) {
        return raceService.progress(playerService.forToken(token), code, request.position(), request.filled());
    }

    /** One of a co-op party's puzzles with its shared board. 425 before the start; 403 if not playing. */
    @GetMapping("/{code}/boards/{position}")
    public CoopPuzzle coopPuzzle(@AuthenticationPrincipal Jwt token, @PathVariable String code, @PathVariable int position) {
        return coopService.puzzle(playerService.forToken(token), code, position);
    }

    /**
     * A change to a cell's shared notes: the digits added and removed, each a bitmask (bit d for
     * digit d), so two players editing the same cell at once both count.
     */
    public record NoteChange(int cell, int add, int remove) {
    }

    /** @param changes one per cell changed, at most one per cell */
    public record NotesRequest(List<NoteChange> changes) {
    }

    /**
     * Changes a co-op board's shared notes, for a party that shares them → the board with the notes
     * as they are now. Notes in filled cells are left out. 409 when the party doesn't share notes;
     * 400 for a cell or digit not on the board.
     */
    @PostMapping("/{code}/boards/{position}/notes")
    public CoopBoard notes(@AuthenticationPrincipal Jwt token, @PathVariable String code, @PathVariable int position,
                           @RequestBody NotesRequest request) {
        return coopService.notes(playerService.forToken(token), code, position, request.changes());
    }

    /** @param cell row-major index; @param digit 1 to 9 */
    public record MoveRequest(int cell, int digit) {
    }

    /** Places a digit on a co-op board: checked, and shared with everyone if it's right. */
    @PostMapping("/{code}/boards/{position}/moves")
    public MoveResult move(@AuthenticationPrincipal Jwt token, @PathVariable String code, @PathVariable int position,
                           @RequestBody MoveRequest request) {
        return coopService.move(playerService.forToken(token), code, position, request.cell(), request.digit());
    }
}
