package dev.noahheller.pidoku.pidokuapi.web;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.util.DisconnectedClientHelper;

/**
 * Turns errors into HTTP problem details ({@code application/problem+json}), e.g.
 * {@code {"status": 404, "title": "Not Found", "detail": "No puzzle has the share code 'X'."}}.
 *
 * <p>Spring's base class already handles its own exceptions and any
 * {@link org.springframework.web.ErrorResponseException}, which is what the API's exceptions
 * extend, so most errors need nothing here.
 */
@Slf4j
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    /**
     * A request value that couldn't be converted, like {@code ?difficulty=impossible}. Spring's
     * default detail only says the conversion failed; when our converter explained why (for
     * difficulties, by listing the valid ones), pass that on.
     */
    @Override
    protected ResponseEntity<Object> handleTypeMismatch(TypeMismatchException ex, HttpHeaders headers,
                                                        HttpStatusCode status, WebRequest request) {
        ResponseEntity<Object> response = super.handleTypeMismatch(ex, headers, status, request);
        if (response != null && response.getBody() instanceof ProblemDetail problem
                && ex.getMostSpecificCause() instanceof IllegalArgumentException cause
                && cause.getMessage() != null) {
            problem.setDetail(cause.getMessage());
        }
        return response;
    }

    /**
     * Anything else is a bug or an outage: a 500 like every other error, logged here with its cause
     * but saying nothing about it, since the message could be about the database or the code.
     */
    @ExceptionHandler(Exception.class)
    ResponseEntity<Object> handleUnexpected(Exception ex, WebRequest request) {
        if (isPlayerGone(ex)) {
            // They closed the page: there's no one left to answer.
            return null;
        }
        log.error("Unexpected error on {}", request.getDescription(false), ex);
        HttpStatus status = HttpStatus.INTERNAL_SERVER_ERROR;
        return handleExceptionInternal(ex, ProblemDetail.forStatus(status), new HttpHeaders(), status, request);
    }

    /**
     * Spring's check looks for a dropped connection anywhere in the causes, and can't tell the
     * player's from the database's. It leaves out failed queries itself, but not a transaction that
     * couldn't be opened.
     */
    private static boolean isPlayerGone(Exception ex) {
        return !(ex instanceof TransactionException)
                && DisconnectedClientHelper.isClientDisconnectedException(ex);
    }
}
