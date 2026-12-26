package dev.noahheller.pidoku.pidokuapi.supporter;

import dev.noahheller.pidoku.pidokuapi.player.CurrentPlayer;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SupporterController {

    private final SupporterService supporterService;

    public SupporterController(SupporterService supporterService) {
        this.supporterService = supporterService;
    }

    /**
     * A new single-use code for the signed-in player to paste into their Ko-fi message, replacing
     * any code they had; it works for {@code SupporterService.CODE_LIFETIME}. The tip it comes with
     * makes them a supporter.
     */
    @PostMapping("/api/players/me/supporter-code")
    public SupporterService.SupporterCode newCode(@CurrentPlayer Player player) {
        return supporterService.newCode(player);
    }
}
