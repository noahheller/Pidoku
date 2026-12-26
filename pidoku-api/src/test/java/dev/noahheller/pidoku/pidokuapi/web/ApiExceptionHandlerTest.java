package dev.noahheller.pidoku.pidokuapi.web;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ApiExceptionHandlerTest {

    @RestController
    static class Failing {

        @GetMapping("/bug")
        void bug() {
            throw new IllegalStateException("a secret about the database");
        }

        @GetMapping("/on-purpose")
        void onPurpose() {
            throw new ApiException(HttpStatus.CONFLICT, "Fit to show.");
        }
    }

    private final MockMvcTester mvc = MockMvcTester.of(List.of(new Failing()),
            builder -> builder.setControllerAdvice(new ApiExceptionHandler()).build());

    @Test
    void anUnexpectedErrorIsAProblemDetailThatSaysNothingAboutTheCause() {
        assertThat(mvc.get().uri("/bug")).hasStatus(HttpStatus.INTERNAL_SERVER_ERROR)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyText().doesNotContain("secret");
    }

    @Test
    void anErrorTheApiMeansToSendKeepsItsStatusAndDetail() {
        assertThat(mvc.get().uri("/on-purpose")).hasStatus(HttpStatus.CONFLICT)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson().extractingPath("$.detail").isEqualTo("Fit to show.");
    }
}
