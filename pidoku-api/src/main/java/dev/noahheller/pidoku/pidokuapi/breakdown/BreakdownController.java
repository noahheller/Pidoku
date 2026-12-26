package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.player.CurrentPlayer;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;



@RestController
public class BreakdownController {

    private final BreakdownService breakdownService;

    public BreakdownController(BreakdownService breakdownService) {
        this.breakdownService = breakdownService;
    }

    /**
     * How a puzzle the player has solved breaks down (see {@link BreakdownService}). 403 until
     * they've solved it, 404 for an unknown share code.
     *
     * <p>Never cached: unlike the puzzle itself, it depends on who's asking. The puzzle's own path
     * ({@code /api/puzzles/{shareCode}}) is cached by the CDN, so this says so explicitly.
     */
    @GetMapping("/api/puzzles/{shareCode}/breakdown")
    public ResponseEntity<PuzzleBreakdown> breakdown(@PathVariable String shareCode, @CurrentPlayer Player player) {
        return answer(breakdownService.breakdown(player, shareCode));
    }

    /**
     * The breakdown with the player's own solve set against it ({@code yours}), from the log their
     * browser sends. A supporter without one gets theirs from their account, as with {@code GET}.
     * {@code notStuck} or {@code takenBack} alone is about that one.
     */
    @PostMapping("/api/puzzles/{shareCode}/breakdown")
    public ResponseEntity<PuzzleBreakdown> compare(@PathVariable String shareCode, @RequestBody SolveSubmission sent,
                                                   @CurrentPlayer Player player) {
        return answer(breakdownService.compare(player, shareCode, sent));
    }

    private static ResponseEntity<PuzzleBreakdown> answer(PuzzleBreakdown breakdown) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(breakdown);
    }
}
