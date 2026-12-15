package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

import java.time.Instant;

/** The errors parties answer with, each rendered as a problem detail. */
public final class PartyExceptions {

    private PartyExceptions() {
    }

    /** Hosting a party needs a Google sign-in, so the weekly limit can't be dodged. 403. */
    static class GoogleRequiredException extends ApiException {

        GoogleRequiredException() {
            super(HttpStatus.FORBIDDEN, "Sign in with Google to host a party.");
        }
    }

    /**
     * A player without a supporter badge has started {@value PartyService#FREE_PARTIES} parties
     * in the last week. 429 with {@code nextPartyAt}, when the next one frees up.
     */
    static class PartyLimitException extends ApiException {

        PartyLimitException(Instant nextPartyAt) {
            super(HttpStatus.TOO_MANY_REQUESTS, problem(nextPartyAt));
        }

        private static ProblemDetail problem(Instant nextPartyAt) {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,
                    "You've hosted your " + PartyService.FREE_PARTIES + " free parties this week. Supporters host as many as they like.");
            problem.setProperty("nextPartyAt", nextPartyAt.toString());
            problem.setProperty("limit", PartyService.FREE_PARTIES);
            return problem;
        }
    }

    /** No party has the code. 404. */
    static class PartyNotFoundException extends ApiException {

        PartyNotFoundException(String code) {
            super(HttpStatus.NOT_FOUND, "There's no party with the code '" + code + "'.");
        }
    }

    /** The party can't do that now: it has started, ended, or is full. 409. */
    static class PartyConflictException extends ApiException {

        PartyConflictException(String detail) {
            super(HttpStatus.CONFLICT, detail);
        }
    }

    /** Only the host may do that, or only a member. 403. */
    static class NotAllowedException extends ApiException {

        NotAllowedException(String detail) {
            super(HttpStatus.FORBIDDEN, detail);
        }
    }

    /** The party hasn't reached its start yet: nothing is shown before then. 425 with {@code startsAt}. */
    static class TooEarlyException extends ApiException {

        TooEarlyException(Instant startsAt) {
            super(HttpStatus.TOO_EARLY, problem(startsAt));
        }

        private static ProblemDetail problem(Instant startsAt) {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_EARLY, "The party hasn't started yet.");
            problem.setProperty("startsAt", startsAt.toString());
            return problem;
        }
    }

    /** A request that doesn't make a party: no puzzles, too many, an unknown mode. 400. */
    public static class InvalidPartyException extends ApiException {

        public InvalidPartyException(String detail) {
            super(HttpStatus.BAD_REQUEST, detail);
        }
    }
}
