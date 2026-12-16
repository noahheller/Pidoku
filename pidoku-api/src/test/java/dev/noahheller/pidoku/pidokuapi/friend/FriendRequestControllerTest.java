package dev.noahheller.pidoku.pidokuapi.friend;

import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.util.List;

import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.googlePlayer;
import static dev.noahheller.pidoku.pidokuapi.support.TestTokens.player;
import static org.assertj.core.api.Assertions.assertThat;

@AutoConfigureMockMvc
class FriendRequestControllerTest extends IntegrationTest {

    @Autowired
    MockMvcTester mvc;

    /** A player signed in with Google, named {@code name}, created by their first request. */
    private RequestPostProcessor google(String uid) {
        return googlePlayer(uid, null);
    }

    /** Creates a Google player with this display name. */
    private void join(String uid, String name) {
        assertThat(mvc.get().uri("/api/players/me").with(google(uid))).hasStatusOk();
        if (name != null) {
            jdbc.update("UPDATE players SET display_name = ? WHERE firebase_uid = ?", name, uid);
        }
    }

    private long idOf(String uid) {
        return jdbc.queryForObject("SELECT id FROM players WHERE firebase_uid = ?", Long.class, uid);
    }

    private String codeOf(String uid) {
        return jdbc.queryForObject("SELECT friend_code FROM players WHERE firebase_uid = ?", String.class, uid);
    }

    private MvcTestResult send(RequestPostProcessor as, String json) {
        return mvc.post().uri("/api/friends/requests").with(as)
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
    }

    private MvcTestResult sendTo(String from, String to) {
        return send(google(from), "{\"playerId\": %d}".formatted(idOf(to)));
    }

    private MvcTestResult accept(String uid, String from) {
        return mvc.post().uri("/api/friends/requests/{id}/accept", idOf(from)).with(google(uid)).exchange();
    }

    private MvcTestResult remove(String uid, String other) {
        return mvc.delete().uri("/api/friends/requests/{id}", idOf(other)).with(google(uid)).exchange();
    }

    private MvcTestResult requests(String uid) {
        return mvc.get().uri("/api/friends/requests").with(google(uid)).exchange();
    }

    private int friendships() {
        return jdbc.queryForObject("SELECT count(*) FROM friendships", Integer.class);
    }

    @Nested
    class Send {

        @Test
        void byIdWaitsForTheOtherPlayer() {
            join("alice", "Alice");
            join("bob", "Bob");

            assertThat(sendTo("alice", "bob")).hasStatusOk().bodyJson().isStrictlyEqualTo("""
                    {"status": "sent", "friend": {"id": %d, "displayName": "Bob", "currentStreak": null}}
                    """.formatted(idOf("bob")));
            assertThat(friendships()).isZero();
            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming[*].displayName").isEqualTo(List.of("Alice"));
            assertThat(requests("alice")).bodyJson().extractingPath("$.outgoing[*].displayName").isEqualTo(List.of("Bob"));
        }

        @Test
        void byCodeIgnoringCaseAndSpaces() {
            join("alice", null);
            join("bob", null);

            assertThat(send(google("alice"), "{\"friendCode\": \" %s \"}".formatted(codeOf("bob").toLowerCase())))
                    .hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("sent");
        }

        @Test
        void whenTheOtherAskedFirstTheyBecomeFriends() {
            join("alice", null);
            join("bob", null);
            sendTo("bob", "alice");

            assertThat(sendTo("alice", "bob")).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("friends");
            assertThat(friendships()).isEqualTo(2);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM friend_requests", Integer.class)).isZero();
        }

        @Test
        void sendingTwiceOrToAFriendChangesNothing() {
            join("alice", null);
            join("bob", null);
            join("carol", null);
            sendTo("alice", "bob");
            befriend("alice", "carol");

            assertThat(sendTo("alice", "bob")).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("sent");
            assertThat(sendTo("alice", "carol")).hasStatusOk().bodyJson().extractingPath("$.status").isEqualTo("friends");
            assertThat(jdbc.queryForObject("SELECT count(*) FROM friend_requests", Integer.class)).isEqualTo(1);
        }

        @Test
        void needsAGoogleSignIn() {
            join("bob", null);
            assertThat(send(player("anon"), "{\"playerId\": %d}".formatted(idOf("bob"))))
                    .hasStatus(HttpStatus.FORBIDDEN)
                    .bodyJson().extractingPath("$.detail").asString().contains("Google");
        }

        @Test
        void unknownPlayersAndCodesAreNotFound() {
            join("alice", null);
            assertThat(send(google("alice"), "{\"playerId\": 999999}")).hasStatus(HttpStatus.NOT_FOUND);
            assertThat(send(google("alice"), "{\"friendCode\": \"ZZZZZZZZ\"}"))
                    .hasStatus(HttpStatus.NOT_FOUND)
                    .bodyJson().extractingPath("$.detail").asString().contains("ZZZZZZZZ");
        }

        @Test
        void yourselfOrNeitherOrBothIsABadRequest() {
            join("alice", null);
            assertThat(sendTo("alice", "alice")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(send(google("alice"), "{\"friendCode\": \"%s\"}".formatted(codeOf("alice"))))
                    .hasStatus(HttpStatus.BAD_REQUEST)
                    .bodyJson().extractingPath("$.detail").asString().contains("your own");
            assertThat(send(google("alice"), "{}")).hasStatus(HttpStatus.BAD_REQUEST);
            assertThat(send(google("alice"), "{\"playerId\": 1, \"friendCode\": \"X\"}")).hasStatus(HttpStatus.BAD_REQUEST);
        }

        @Test
        void aDailyLimitStopsSpam() {
            join("alice", null);
            for (int i = 0; i < FriendRequestService.DAILY_SENDS; i++) {
                join("p" + i, null);
                assertThat(sendTo("alice", "p" + i)).hasStatusOk();
            }
            join("one-more", null);

            assertThat(sendTo("alice", "one-more"))
                    .hasStatus(HttpStatus.TOO_MANY_REQUESTS)
                    .bodyJson().extractingPath("$.limit").isEqualTo(FriendRequestService.DAILY_SENDS);
        }

        @Test
        void cancellingARequestDoesntGiveTheSendBack() {
            join("alice", null);
            join("bob", null);
            for (int i = 0; i < FriendRequestService.DAILY_SENDS; i++) {
                assertThat(sendTo("alice", "bob")).hasStatusOk();
                assertThat(remove("alice", "bob")).hasStatus(HttpStatus.NO_CONTENT);
            }

            assertThat(sendTo("alice", "bob")).hasStatus(HttpStatus.TOO_MANY_REQUESTS);
            // A day on, they count no more.
            jdbc.update("UPDATE friend_request_sends SET sent_at = sent_at - interval '25 hours'");
            assertThat(sendTo("alice", "bob")).hasStatusOk();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM friend_request_sends", Integer.class)).isOne();
        }
    }

    @Nested
    class Accept {

        @Test
        void makesBothFriends() {
            join("alice", "Alice");
            join("bob", "Bob");
            sendTo("alice", "bob");

            assertThat(accept("bob", "alice")).hasStatusOk().bodyJson().isStrictlyEqualTo("""
                    {"id": %d, "displayName": "Alice", "currentStreak": null}
                    """.formatted(idOf("alice")));
            assertThat(mvc.get().uri("/api/friends").with(google("alice"))).bodyJson()
                    .extractingPath("$[*].displayName").isEqualTo(List.of("Bob"));
            assertThat(requests("alice")).bodyJson().isStrictlyEqualTo("{\"incoming\": [], \"outgoing\": []}");
        }

        @Test
        void withoutARequestIsNotFound() {
            join("alice", null);
            join("bob", null);
            assertThat(accept("bob", "alice")).hasStatus(HttpStatus.NOT_FOUND);
        }

        @Test
        void needsAGoogleSignIn() {
            join("alice", null);
            assertThat(mvc.get().uri("/api/players/me").with(player("anon"))).hasStatusOk();
            sendTo("alice", "anon");

            assertThat(mvc.post().uri("/api/friends/requests/{id}/accept", idOf("alice")).with(player("anon")))
                    .hasStatus(HttpStatus.FORBIDDEN);
            // They still see it, to accept once signed in.
            assertThat(mvc.get().uri("/api/friends/requests").with(player("anon"))).bodyJson()
                    .extractingPath("$.incoming[*].playerId").isEqualTo(List.of((int) idOf("alice")));
        }
    }

    @Nested
    class Remove {

        @Test
        void decliningHidesItFromTheRecipientButNotTheSender() {
            join("alice", null);
            join("bob", null);
            sendTo("alice", "bob");

            assertThat(remove("bob", "alice")).hasStatus(HttpStatus.NO_CONTENT);

            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming").asArray().isEmpty();
            assertThat(requests("alice")).bodyJson().extractingPath("$.outgoing").asArray().hasSize(1);
            // Asking again during the cooldown changes nothing.
            assertThat(sendTo("alice", "bob")).hasStatusOk();
            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming").asArray().isEmpty();
        }

        @Test
        void afterTheCooldownTheSenderMayAskAgain() {
            join("alice", null);
            join("bob", null);
            sendTo("alice", "bob");
            remove("bob", "alice");
            jdbc.update("UPDATE friend_requests SET declined_at = now() - interval '8 days'");

            assertThat(sendTo("alice", "bob")).hasStatusOk();
            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming").asArray().hasSize(1);
        }

        @Test
        void theRecipientMayStillAcceptADeclinedRequest() {
            join("alice", null);
            join("bob", null);
            sendTo("alice", "bob");
            remove("bob", "alice");

            assertThat(accept("bob", "alice")).hasStatusOk();
            assertThat(friendships()).isEqualTo(2);
        }

        @Test
        void cancellingDeletesIt() {
            join("alice", null);
            join("bob", null);
            sendTo("alice", "bob");

            assertThat(remove("alice", "bob")).hasStatus(HttpStatus.NO_CONTENT);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM friend_requests", Integer.class)).isZero();
        }

        @Test
        void requestsFromBannedPlayersAreNeverShown() {
            join("cheater", null);
            join("bob", null);
            sendTo("cheater", "bob");
            jdbc.update("UPDATE players SET banned_at = now() WHERE firebase_uid = 'cheater'");

            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming").asArray().isEmpty();
            assertThat(requests("cheater")).bodyJson().extractingPath("$.outgoing").asArray().hasSize(1);
        }

        @Test
        void requestsComeWithMutualFriends() {
            join("alice", null);
            join("bob", null);
            befriend("alice", "carol");
            befriend("bob", "carol");
            sendTo("alice", "bob");

            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming[0].mutualFriends").isEqualTo(1);
        }
    }

    @Nested
    class Suggestions {

        private MvcTestResult suggestions(String uid) {
            return mvc.get().uri("/api/friends/suggestions").with(google(uid)).exchange();
        }

        @Test
        void areFriendsOfFriendsByMutualFriends() {
            for (String uid : new String[]{"me", "ada", "bea", "cy", "dee", "eve"}) {
                join(uid, uid.substring(0, 1).toUpperCase() + uid.substring(1));
            }
            befriend("me", "ada");
            befriend("me", "bea");
            befriend("ada", "cy");
            befriend("bea", "cy");
            befriend("ada", "dee");

            assertThat(suggestions("me")).hasStatusOk().bodyJson().isStrictlyEqualTo("""
                    [{"playerId": %d, "displayName": "Cy", "mutualFriends": 2, "mutualNames": ["Ada", "Bea"]},
                     {"playerId": %d, "displayName": "Dee", "mutualFriends": 1, "mutualNames": ["Ada"]}]
                    """.formatted(idOf("cy"), idOf("dee")));
        }

        @Test
        void leaveOutFriendsRequestsPrivateAnonymousAndBannedPlayers() {
            for (String uid : new String[]{"me", "ada", "friend", "asked", "asker", "private", "banned", "shown"}) {
                join(uid, uid);
            }
            befriend("me", "ada");
            for (String uid : new String[]{"friend", "asked", "asker", "private", "banned", "anon", "shown"}) {
                befriend("ada", uid);
            }
            befriend("me", "friend");
            sendTo("me", "asked");
            sendTo("asker", "me");
            remove("me", "asker");
            jdbc.update("UPDATE players SET profile_visibility = 'private' WHERE firebase_uid = 'private'");
            jdbc.update("UPDATE players SET banned_at = now() WHERE firebase_uid = 'banned'");

            assertThat(suggestions("me")).hasStatusOk().bodyJson()
                    .extractingPath("$[*].displayName").isEqualTo(List.of("shown"));
        }
    }

    @Nested
    class LegacyAdd {

        private MvcTestResult add(RequestPostProcessor as, String code) {
            return mvc.post().uri("/api/friends").with(as)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"friendCode\": \"%s\"}".formatted(code)).exchange();
        }

        @Test
        void sendsARequestAndSaysSo() {
            join("alice", null);
            join("bob", "Bob");

            assertThat(add(google("alice"), codeOf("bob")))
                    .hasStatus(HttpStatus.CONFLICT)
                    .bodyJson().extractingPath("$.detail").asString().contains("Friend request sent to Bob");
            assertThat(requests("bob")).bodyJson().extractingPath("$.incoming").asArray().hasSize(1);
        }

        @Test
        void returnsTheFriendWhenItMadeThemFriends() {
            join("alice", null);
            join("bob", "Bob");
            sendTo("bob", "alice");

            assertThat(add(google("alice"), codeOf("bob"))).hasStatusOk()
                    .bodyJson().extractingPath("$.displayName").isEqualTo("Bob");
        }

        @Test
        void needsAGoogleSignIn() {
            join("bob", null);
            assertThat(add(player("anon"), codeOf("bob"))).hasStatus(HttpStatus.FORBIDDEN);
        }
    }

    @Test
    void needsAToken() {
        assertThat(mvc.get().uri("/api/friends/requests")).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(mvc.get().uri("/api/friends/suggestions")).hasStatus(HttpStatus.UNAUTHORIZED);
        assertThat(mvc.post().uri("/api/friends/requests").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .hasStatus(HttpStatus.UNAUTHORIZED);
    }
}
