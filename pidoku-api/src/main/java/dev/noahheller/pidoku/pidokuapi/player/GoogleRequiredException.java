package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.http.HttpStatus;

/** Something only players signed in with Google can do, asked for by an anonymous one. 403. */
public class GoogleRequiredException extends ApiException {

    /** @param detail what to sign in for, for the player, e.g. "Sign in with Google to add friends." */
    public GoogleRequiredException(String detail) {
        super(HttpStatus.FORBIDDEN, detail);
    }
}
