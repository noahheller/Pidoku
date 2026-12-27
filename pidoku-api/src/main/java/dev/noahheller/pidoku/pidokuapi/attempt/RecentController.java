package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.player.CurrentPlayer;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** The player's recent puzzles. Needs a Firebase ID token (it's under /api/players). */
@RestController
public class RecentController {

    private final RecentService recentService;

    public RecentController(RecentService recentService) {
        this.recentService = recentService;
    }

    /**
     * The last {@value RecentService#LIMIT} puzzles the player played, unfinished first ("Continue"),
     * then the latest solves with their times. Dailies are included.
     */
    @GetMapping("/api/players/me/recent")
    public List<RecentPuzzle> recent(@CurrentPlayer Player player) {
        return recentService.recent(player);
    }
}
