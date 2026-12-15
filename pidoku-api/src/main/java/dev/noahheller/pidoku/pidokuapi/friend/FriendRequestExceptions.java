package dev.noahheller.pidoku.pidokuapi.friend;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/** The errors friend requests answer with, each rendered as a problem detail. */
final class FriendRequestExceptions {

    private FriendRequestExceptions() {
    }

    /**
     * Sending or accepting a request needs a Google sign-in, so a friendship is with someone who
     * won't vanish with a cleared browser. 403.
     */
    static class GoogleRequiredException extends ApiException {

        GoogleRequiredException() {
            super(HttpStatus.FORBIDDEN, "Sign in with Google to add friends.");
        }
    }

    /** There's no player with the id. 404. */
    static class PlayerNotFoundException extends ApiException {

        PlayerNotFoundException(long id) {
            super(HttpStatus.NOT_FOUND, "There's no player with the id " + id + ".");
        }
    }

    /** A request to yourself, by id. 400. (By friend code it's {@link OwnFriendCodeException}.) */
    static class RequestToSelfException extends ApiException {

        RequestToSelfException() {
            super(HttpStatus.BAD_REQUEST, "You can't send yourself a friend request.");
        }
    }

    /** No request from the player to accept. 404. */
    static class RequestNotFoundException extends ApiException {

        RequestNotFoundException(long senderId) {
            super(HttpStatus.NOT_FOUND, "There's no friend request from the player " + senderId + ".");
        }
    }

    /** The player sent {@value FriendRequestService#DAILY_SENDS} requests in the last 24 hours. 429. */
    static class TooManyRequestsException extends ApiException {

        TooManyRequestsException() {
            super(HttpStatus.TOO_MANY_REQUESTS, problem());
        }

        private static ProblemDetail problem() {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,
                    "You've sent " + FriendRequestService.DAILY_SENDS + " friend requests today. Try again tomorrow.");
            problem.setProperty("limit", FriendRequestService.DAILY_SENDS);
            return problem;
        }
    }

    /**
     * The old {@code POST /api/friends} made friends at once; now it sends a request. 409, so app
     * versions from before requests show the detail rather than a new friend.
     */
    static class RequestSentException extends ApiException {

        RequestSentException(String name) {
            super(HttpStatus.CONFLICT, "Friend request sent to " + (name == null ? "them" : name)
                    + ". You'll be friends once they accept.");
        }
    }
}
