package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.http.HttpStatus;

/**
 * A party race's attempt was completed after the race's time limit, which ended it even if no one
 * has looked since. Rendered as a 409 problem detail.
 */
public class RaceOverException extends ApiException {

    public RaceOverException() {
        super(HttpStatus.CONFLICT, "This race is over: its time ran out before the puzzle was solved.");
    }
}
