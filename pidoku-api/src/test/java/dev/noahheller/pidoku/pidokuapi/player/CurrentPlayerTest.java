package dev.noahheller.pidoku.pidokuapi.player;

import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

/** A player is created by their first request, but not by one that's refused for what it asks. */
@AutoConfigureMockMvc
class CurrentPlayerTest extends IntegrationTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    @Qualifier("requestMappingHandlerMapping") // Actuator has one too.
    RequestMappingHandlerMapping endpoints;

    private int players() {
        return jdbc.queryForObject("SELECT count(*) FROM players", Integer.class);
    }

    @Test
    void aFirstRequestCreatesThePlayerOnce() {
        assertThat(mvc.get().uri("/api/players/me/recent").with(player("alice"))).hasStatusOk();
        assertThat(mvc.get().uri("/api/friends").with(player("alice"))).hasStatusOk();

        assertThat(players()).isOne();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            GET  | /api/players/me/streak                     |
            GET  | /api/players/me/streak?today=yesterday     |
            GET  | /api/players/nobody/profile?today=2026-1-1 |
            POST | /api/attempts                              | {}
            POST | /api/attempts                              | not json
            POST | /api/attempts/1/complete                   | {"grid": [1], "mistakes": -1}
            POST | /api/attempts/one/hint                     | {"values": [0]}
            POST | /api/practice/drills                       | {}
            POST | /api/parties                               | {"mode": "chess"}
            POST | /api/friends/requests                      | {}
            POST | /api/friends/requests                      | {"playerId": 1, "friendCode": "K3M9QA"}
            POST | /api/events                                | [{"type": "keystroke"}]
            POST | /api/events                                | [{}]
            POST | /api/events                                | [null]
            """)
    void aBadRequestCreatesNoPlayer(String method, String uri, String body) {
        assertThat(mvc.method(HttpMethod.valueOf(method)).uri(uri).with(player("alice"))
                .contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body)).hasStatus(HttpStatus.BAD_REQUEST);

        assertThat(players()).isZero();
    }

    /** The same for every endpoint: see {@link CurrentPlayer} for why these two rules are enough. */
    @Test
    void theCurrentPlayerIsWorkedOutAfterEveryCheckOfTheRequest() {
        List<HandlerMethod> methods = endpoints.getHandlerMethods().values().stream()
                .filter(method -> Arrays.stream(method.getMethodParameters()).anyMatch(CurrentPlayerTest::isCurrentPlayer))
                .toList();

        assertThat(methods).hasSizeGreaterThan(30)
                .allSatisfy(method -> {
                    MethodParameter[] parameters = method.getMethodParameters();
                    assertThat(isCurrentPlayer(parameters[parameters.length - 1])).as("@CurrentPlayer is last").isTrue();
                    assertThat(method.shouldValidateArguments()).as("has constraints directly on a parameter").isFalse();
                });
    }

    private static boolean isCurrentPlayer(MethodParameter parameter) {
        return parameter.hasParameterAnnotation(CurrentPlayer.class);
    }

    @Test
    void tooManyEventsCreateNoPlayer() {
        String events = String.join(",", Collections.nCopies(51, "{\"type\": \"share\"}"));
        assertThat(mvc.post().uri("/api/events").with(player("alice"))
                .contentType(MediaType.APPLICATION_JSON).content("[" + events + "]")).hasStatus(HttpStatus.BAD_REQUEST);

        assertThat(players()).isZero();
    }

    @Test
    void aBatchOfNoEventsCreatesNoPlayer() {
        assertThat(mvc.post().uri("/api/events").with(player("alice"))
                .contentType(MediaType.APPLICATION_JSON).content("[]")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(players()).isZero();
    }
}
