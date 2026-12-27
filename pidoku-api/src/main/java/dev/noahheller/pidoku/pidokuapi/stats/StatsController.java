package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.player.CurrentPlayer;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
public class StatsController {

    private final SolvesService solvesService;
    private final DigitsService digitsService;

    public StatsController(SolvesService solvesService, DigitsService digitsService) {
        this.solvesService = solvesService;
        this.digitsService = digitsService;
    }

    /**
     * Every puzzle the signed-in player has finished, a row each, for the stats page and the Lab
     * (see {@link PlayerSolves}). {@code today} is the player's local date, for the streak; 400 if it
     * isn't the date anywhere.
     */
    @GetMapping("/api/players/me/stats/solves")
    public ResponseEntity<PlayerSolves> solves(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate today,
                                               @CurrentPlayer Player player) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(solvesService.forPlayer(player, today));
    }

    /**
     * The signed-in supporter's kept solves digit by digit, for the Lab (see {@link PlayerDigits}).
     * 403 for anyone who isn't a supporter.
     */
    @GetMapping("/api/players/me/stats/digits")
    public ResponseEntity<PlayerDigits> digits(@CurrentPlayer Player player) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(digitsService.forPlayer(player));
    }
}
