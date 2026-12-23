package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
public class StatsController {

    private final StatsService statsService;
    private final SolvesService solvesService;
    private final DigitsService digitsService;
    private final PlayerService playerService;

    public StatsController(StatsService statsService, SolvesService solvesService, DigitsService digitsService, PlayerService playerService) {
        this.statsService = statsService;
        this.solvesService = solvesService;
        this.digitsService = digitsService;
        this.playerService = playerService;
    }

    /**
     * The signed-in player's stats per difficulty, e.g.
     * {@code GET /api/players/me/stats?today=2026-11-26&source=daily&assisted=true}.
     * {@code source} is all (the default), daily or random. Solves with hints or auto notes are
     * left out unless {@code assisted=true}, so averages compare like with like. {@code today} is
     * the player's local date, for the streak. 400 for an unknown source, or a {@code today} that
     * isn't the date anywhere.
     *
     * <p>The app works its stats out from {@link #solves} since 2026-12; this stays for pages opened
     * before then.
     */
    @GetMapping("/api/players/me/stats")
    public PlayerStats stats(@AuthenticationPrincipal Jwt token,
                             @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate today,
                             @RequestParam(defaultValue = "all") StatsSource source,
                             @RequestParam(defaultValue = "false") boolean assisted) {
        return statsService.forPlayer(playerService.forToken(token), source, assisted, today);
    }

    /**
     * Every puzzle the signed-in player has finished, a row each, for the stats page and the Lab
     * (see {@link PlayerSolves}). {@code today} is the player's local date, for the streak; 400 if it
     * isn't the date anywhere.
     */
    @GetMapping("/api/players/me/stats/solves")
    public ResponseEntity<PlayerSolves> solves(@AuthenticationPrincipal Jwt token,
                                               @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate today) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(solvesService.forPlayer(playerService.forToken(token), today));
    }

    /**
     * The signed-in supporter's kept solves digit by digit, for the Lab (see {@link PlayerDigits}).
     * 403 for anyone who isn't a supporter.
     */
    @GetMapping("/api/players/me/stats/digits")
    public ResponseEntity<PlayerDigits> digits(@AuthenticationPrincipal Jwt token) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(digitsService.forPlayer(playerService.forToken(token)));
    }
}
