package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.player.CurrentPlayer;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PatternsController {

    private final PatternsService patternsService;

    public PatternsController(PatternsService patternsService) {
        this.patternsService = patternsService;
    }

    /**
     * Which techniques keep holding the signed-in player up, and which they get past on their own,
     * across the solves kept in their account (see {@link PatternsService}). 403 for anyone who
     * isn't a supporter.
     */
    @GetMapping("/api/players/me/patterns")
    public ResponseEntity<PlayerPatterns> patterns(@CurrentPlayer Player player) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(patternsService.forPlayer(player));
    }
}
