package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class BreakdownController {

    private final BreakdownService breakdownService;
    private final PlayerService playerService;

    public BreakdownController(BreakdownService breakdownService, PlayerService playerService) {
        this.breakdownService = breakdownService;
        this.playerService = playerService;
    }

    /**
     * How a puzzle the player has solved breaks down (see {@link BreakdownService}). 403 until
     * they've solved it, 404 for an unknown share code.
     *
     * <p>Never cached: unlike the puzzle itself, it depends on who's asking. The puzzle's own path
     * ({@code /api/puzzles/{shareCode}}) is cached by the CDN, so this says so explicitly.
     */
    @GetMapping("/api/puzzles/{shareCode}/breakdown")
    public ResponseEntity<PuzzleBreakdown> breakdown(@AuthenticationPrincipal Jwt token, @PathVariable String shareCode) {
        return answer(breakdownService.breakdown(playerService.forToken(token), shareCode, null, null, null, null));
    }

    /**
     * @param placements the player's solve as their browser recorded it, {@code [t, cell, digit]}
     *                   each; may be left out. Not bounded here: SolveLog drops one that's too long
     * @param hints      when they took hint steps; may be left out
     * @param notes      the player's notes as they changed, {@code [t, cell, mask]} each (mask bit
     *                   {@code 1 << digit}); may be left out. Used for this answer only, never kept
     * @param notStuck   the times of moves the player said they weren't stuck before; may be left
     *                   out. Used for this answer only, never kept
     */
    public record CompareRequest(List<List<Long>> placements, List<Long> hints, List<List<Long>> notes, List<Long> notStuck) {
    }

    /**
     * The breakdown with the player's own solve set against it ({@code yours}), from the log their
     * browser sends. A supporter without one gets theirs from their account, as with {@code GET}.
     */
    @PostMapping("/api/puzzles/{shareCode}/breakdown")
    public ResponseEntity<PuzzleBreakdown> compare(@AuthenticationPrincipal Jwt token, @PathVariable String shareCode,
                                                   @RequestBody CompareRequest request) {
        return answer(breakdownService.breakdown(playerService.forToken(token), shareCode, request.placements(), request.hints(),
                request.notes(), request.notStuck()));
    }

    private static ResponseEntity<PuzzleBreakdown> answer(PuzzleBreakdown breakdown) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(breakdown);
    }
}
