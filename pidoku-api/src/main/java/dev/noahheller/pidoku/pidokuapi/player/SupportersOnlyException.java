package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.http.HttpStatus;

/** Something that's a thank-you for supporters, asked for by a player without the badge. 403. */
public class SupportersOnlyException extends ApiException {

    /** @param detail what it is, for the player, e.g. "The Lab is a thank-you for supporters." */
    public SupportersOnlyException(String detail) {
        super(HttpStatus.FORBIDDEN, detail);
    }
}
