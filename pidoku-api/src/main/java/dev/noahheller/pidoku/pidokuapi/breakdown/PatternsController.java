package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PatternsController {

    private final PatternsService patternsService;
    private final PlayerService playerService;

    public PatternsController(PatternsService patternsService, PlayerService playerService) {
        this.patternsService = patternsService;
        this.playerService = playerService;
    }

    /**
     * Which techniques keep holding the signed-in player up, and which they get past on their own,
     * across the solves kept in their account (see {@link PatternsService}). 403 for anyone who
     * isn't a supporter.
     */
    @GetMapping("/api/players/me/patterns")
    public ResponseEntity<PlayerPatterns> patterns(@AuthenticationPrincipal Jwt token) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(patternsService.forPlayer(playerService.forToken(token)));
    }
}
