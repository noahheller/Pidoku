package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

import java.time.Instant;
import java.util.Arrays;
import java.util.stream.Collectors;

/** The errors practice mode answers with, each rendered as a problem detail. */
final class PracticeExceptions {

    private PracticeExceptions() {
    }

    /**
     * A player without a supporter badge has started their {@value PracticeService#FREE_DRILLS}
     * drills for the last 24 hours. 429 with {@code nextDrillAt}, when the next one frees up.
     */
    static class DrillLimitException extends ApiException {

        DrillLimitException(Instant nextDrillAt) {
            super(HttpStatus.TOO_MANY_REQUESTS, problem(nextDrillAt));
        }

        private static ProblemDetail problem(Instant nextDrillAt) {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS,
                    "You've used your " + PracticeService.FREE_DRILLS + " free drills for the last 24 hours. Supporters get unlimited drills.");
            problem.setProperty("nextDrillAt", nextDrillAt.toString());
            problem.setProperty("limit", PracticeService.FREE_DRILLS);
            return problem;
        }
    }

    /** Drills of a technique open once the player has finished its lesson. 403. */
    static class LessonRequiredException extends ApiException {

        LessonRequiredException(StrategyEnum strategy) {
            super(HttpStatus.FORBIDDEN, "Finish the " + strategy.name() + " lesson to unlock its drills.");
        }
    }

    /** Combo lessons are a thank-you for supporters. 403. */
    static class SupportersOnlyException extends ApiException {

        SupportersOnlyException() {
            super(HttpStatus.FORBIDDEN, "Combo lessons are a thank-you for supporters.");
        }
    }

    /** The technique has no combo lesson. 404. */
    static class NoComboException extends ApiException {

        NoComboException(StrategyEnum strategy) {
            super(HttpStatus.NOT_FOUND, "There's no combo lesson for " + strategy.name() + ".");
        }
    }

    /** No drill of the technique is stored yet. 404. */
    static class NoDrillsException extends ApiException {

        NoDrillsException(StrategyEnum strategy) {
            super(HttpStatus.NOT_FOUND, "There are no drills for " + strategy.name() + " yet.");
        }
    }

    /** The player has no drill attempt with the id. 404. */
    static class DrillNotFoundException extends ApiException {

        DrillNotFoundException(long id) {
            super(HttpStatus.NOT_FOUND, "No drill with id " + id + ".");
        }
    }

    /** An answer to a drill that's already been solved or given up. 409. */
    static class DrillFinishedException extends ApiException {

        DrillFinishedException() {
            super(HttpStatus.CONFLICT, "This drill is already finished.");
        }
    }

    /**
     * An unfinished drill that an engine change has left with nothing for its technique to do
     * (or whose technique is gone). 410: starting a drill of the technique again gives a new one.
     */
    static class DrillOutdatedException extends ApiException {

        DrillOutdatedException() {
            super(HttpStatus.GONE, "This drill doesn't work with the current solver any more. Start a new one from Practice.");
        }
    }

    /** An answer that doesn't fit the drill's board. 400. */
    static class InvalidDrillAnswerException extends ApiException {

        InvalidDrillAnswerException(String detail) {
            super(HttpStatus.BAD_REQUEST, detail);
        }
    }

    /** A technique the engine doesn't have. 400, listing the ones it does. */
    static class UnknownStrategyException extends ApiException {

        UnknownStrategyException(String name) {
            super(HttpStatus.BAD_REQUEST, "Unknown technique '" + name + "'. Use one of: "
                    + Arrays.stream(StrategyEnum.values()).map(Enum::name).collect(Collectors.joining(", ")) + ".");
        }
    }

    /** @throws UnknownStrategyException if {@code name} isn't a {@link StrategyEnum} name */
    static StrategyEnum strategy(String name) {
        try {
            return StrategyEnum.valueOf(name);
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new UnknownStrategyException(name);
        }
    }
}
