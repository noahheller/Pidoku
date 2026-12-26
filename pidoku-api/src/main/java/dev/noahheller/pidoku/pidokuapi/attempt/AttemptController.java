package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** A player's attempts at puzzles. Every endpoint needs a Firebase ID token (see SecurityConfig). */
@Slf4j
@RestController
@RequestMapping("/api/attempts")
public class AttemptController {

    private final AttemptService attemptService;
    private final HintService hintService;
    private final PlayerService playerService;
    private final SolveLogService solveLogs;

    public AttemptController(AttemptService attemptService, HintService hintService, PlayerService playerService,
                             SolveLogService solveLogs) {
        this.attemptService = attemptService;
        this.hintService = hintService;
        this.playerService = playerService;
        this.solveLogs = solveLogs;
    }

    /** @param restart true when the player restarted the puzzle; may be left out */
    public record StartRequest(@NotNull Long puzzleId, Boolean restart) {

        boolean isRestart() {
            return Boolean.TRUE.equals(restart);
        }
    }

    /**
     * @param grid     the finished grid, flat and row-major like the puzzle's {@code solution}
     * @param mistakes wrong digits entered along the way
     * @param activeMs the client's own timer, paused while the tab was hidden; may be left out
     * @param lateByMs how long ago the puzzle was solved, when the completion couldn't be sent at
     *                 the time; left out when it's sent right away
     * @param autoNotesUsed the player used Auto notes; may be left out
     * @param placements    the solve as the browser recorded it, {@code [t, cell, digit]} each (see
     *                      {@link dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog}); kept for
     *                      supporters. May be left out. Not bounded here: one that doesn't check
     *                      out, or is too long, is dropped by SolveLog, never the solve
     * @param hints         when the hint steps were taken, on the game clock; may be left out
     */
    public record CompleteRequest(@NotNull @Size(max = Grids.MAX_CELLS) List<@NotNull Integer> grid,
                                  @Min(0) @Max(Penalties.MAX_MISTAKES) int mistakes,
                                  @Min(0) Long activeMs, @Min(0) Long lateByMs, Boolean autoNotesUsed,
                                  List<List<Long>> placements, List<Long> hints) {
    }

    /**
     * An unfinished board, as {@link AttemptProgress}.
     *
     * @param autoNotesUsed the player has used Auto notes; may be left out
     */
    public record ProgressRequest(@NotNull @Size(max = Grids.MAX_CELLS) List<@NotNull Integer> values,
                                  @NotNull @Size(max = Grids.MAX_CELLS) List<@NotNull Integer> notes,
                                  @Min(0) @Max(Penalties.MAX_MISTAKES) int mistakes, @Min(0) long activeMs,
                                  Boolean autoNotesUsed) {

        AttemptProgress toProgress() {
            return new AttemptProgress(values.stream().mapToInt(Integer::intValue).toArray(),
                    notes.stream().mapToInt(Integer::intValue).toArray(), mistakes, activeMs);
        }
    }

    /**
     * The board a hint is asked for.
     *
     * @param notes each cell's notes as a bitmask; may be left out
     */
    public record HintRequest(@NotNull @Size(max = Grids.MAX_CELLS) List<@NotNull Integer> values,
                              @Size(max = Grids.MAX_CELLS) List<@NotNull Integer> notes) {

        int[] valueArray() {
            return values.stream().mapToInt(Integer::intValue).toArray();
        }

        int[] noteArray() {
            return notes == null ? null : notes.stream().mapToInt(Integer::intValue).toArray();
        }
    }

    /**
     * Starts the clock on a puzzle: the frontend calls this when the player opens it (for a daily,
     * when they press Start). Returns the
     * player's unfinished attempt at the puzzle, creating it if there isn't one, so opening the
     * puzzle again doesn't restart the clock. With {@code "restart": true} (the player wiped the
     * board and started over) the unfinished attempt's clock starts again from now.
     */
    @PostMapping
    public AttemptResponse start(@AuthenticationPrincipal Jwt token, @Valid @RequestBody StartRequest request) {
        return AttemptResponse.from(attemptService.start(playerService.forToken(token), request.puzzleId(), request.isRestart()));
    }

    /**
     * Completes an attempt with the solved grid; 422 if the grid isn't the solution. The response's
     * {@code elapsedMs} is the solve time as the server measured it, less {@code lateByMs} for a
     * completion sent late.
     */
    @PostMapping("/{id}/complete")
    public AttemptResponse complete(@AuthenticationPrincipal Jwt token, @PathVariable long id,
                                    @Valid @RequestBody CompleteRequest request) {
        int[] grid = request.grid().stream().mapToInt(Integer::intValue).toArray();
        Player player = playerService.forToken(token);
        Attempt attempt = attemptService.complete(player, id, grid, request.mistakes(),
                request.activeMs(), request.lateByMs(), Boolean.TRUE.equals(request.autoNotesUsed()));
        try {
            solveLogs.keep(player, attempt.getId(), attempt.getPuzzle(), attempt.getCompletedAt(), request.placements(), request.hints());
        } catch (RuntimeException e) {
            // The solve is recorded; its log is a nice extra that must not take the solve down with it.
            log.warn("Couldn't keep the solve log of attempt {}", attempt.getId(), e);
        }
        return AttemptResponse.from(attempt);
    }

    /**
     * A hint for the board: each call reveals the next step of the solver's next move (where, what
     * to look for, the answer) and adds its penalty to the attempt; asking again once the answer is
     * shown costs nothing. 422 with {@code wrongCells} if the board has wrong digits, 409 if the
     * attempt is complete or there's no next step, 400 if the board doesn't fit the puzzle.
     */
    @PostMapping("/{id}/hint")
    public HintResponse hint(@AuthenticationPrincipal Jwt token, @PathVariable long id,
                             @Valid @RequestBody HintRequest request) {
        return hintService.hint(playerService.forToken(token), id, request.valueArray(), request.noteArray());
    }

    /**
     * Saves an unfinished attempt's board, notes, mistakes and timer, so the player can carry on
     * from it on another device: the frontend sends it every few moves and when the page is hidden.
     * 204; nothing changes if the attempt is already complete. 400 if the board doesn't fit the
     * puzzle.
     */
    @PutMapping("/{id}/progress")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveProgress(@AuthenticationPrincipal Jwt token, @PathVariable long id,
                             @Valid @RequestBody ProgressRequest request) {
        attemptService.saveProgress(playerService.forToken(token), id, request.toProgress(),
                Boolean.TRUE.equals(request.autoNotesUsed()));
    }
}
