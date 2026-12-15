package dev.noahheller.pidoku.pidokuapi.friend;

import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestExceptions.RequestSentException;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestService.FriendRequests;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestService.SentRequest;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestService.Status;
import dev.noahheller.pidoku.pidokuapi.friend.FriendRequestService.Suggestion;
import dev.noahheller.pidoku.pidokuapi.player.FirebaseTokens;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import dev.noahheller.pidoku.pidokuapi.profile.PlayerProfile;
import dev.noahheller.pidoku.pidokuapi.profile.ProfileService;
import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** The signed-in player's friends. Every endpoint needs a Firebase ID token (see SecurityConfig). */
@RestController
@RequestMapping("/api/friends")
public class FriendController {

    private final FriendService friendService;
    private final FriendRequestService requestService;
    private final PlayerService playerService;
    private final ProfileService profileService;

    public FriendController(FriendService friendService, FriendRequestService requestService,
                            PlayerService playerService, ProfileService profileService) {
        this.friendService = friendService;
        this.requestService = requestService;
        this.playerService = playerService;
        this.profileService = profileService;
    }

    /**
     * The player's friends. With {@code ?today=2026-11-17} (the player's local date) each comes with
     * their current daily streak; 400 if that isn't the date anywhere in the world.
     */
    @GetMapping
    public List<Friend> list(@AuthenticationPrincipal Jwt token,
                             @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate today) {
        return friendService.friendsOf(playerService.forToken(token), today);
    }

    /**
     * One friend's profile, e.g. {@code GET /api/friends/12?today=2026-11-17}. Kept for app
     * versions from before {@code GET /api/players/{id}/profile}, which replaces it. 404 if they
     * aren't friends, or their profile is private.
     */
    @GetMapping("/{friendId}")
    public PlayerProfile profile(@AuthenticationPrincipal Jwt token, @PathVariable long friendId,
                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate today) {
        Player viewer = playerService.forToken(token);
        PlayerProfile profile = profileService.profile(viewer, FirebaseTokens.isGoogle(token), friendId, today);
        if (profile.friendsSince() == null) {
            throw new FriendNotFoundException(friendId);
        }
        return profile;
    }

    /** @param friendCode the other player's code, from {@code GET /api/players/me} */
    public record AddRequest(String friendCode) {
    }

    /**
     * Deprecated: from app versions before friend requests, which made friends by code at once.
     * Sends a request instead: 200 with the friend if that made them friends (they'd asked
     * first, or already were), otherwise 409 saying a request was sent, which old versions show
     * as an error message. 403 without a Google sign-in.
     */
    @Deprecated
    @PostMapping
    public Friend add(@AuthenticationPrincipal Jwt token, @RequestBody AddRequest request) {
        SentRequest sent = requestService.sendByCode(playerService.forToken(token), request.friendCode());
        if (sent.status() != Status.FRIENDS) {
            throw new RequestSentException(sent.friend().displayName());
        }
        return sent.friend();
    }

    /** The requests waiting for the player, and the ones they sent that are still waiting. */
    @GetMapping("/requests")
    public FriendRequests requests(@AuthenticationPrincipal Jwt token) {
        return requestService.requests(playerService.forToken(token));
    }

    /**
     * Who to ask: by player id (from a leaderboard or a profile) or by friend code (typed in, or
     * from a {@code /f/{code}} link). Exactly one.
     */
    public record SendRequest(Long playerId, String friendCode) {
    }

    /**
     * Asks another player to be friends; they become friends at once if the other had asked
     * first. 403 without a Google sign-in, 404 for an unknown player or code, 400 for yourself or
     * neither or both of id and code, 429 past the daily limit.
     */
    @PostMapping("/requests")
    public SentRequest send(@AuthenticationPrincipal Jwt token, @RequestBody SendRequest request) {
        if ((request.playerId() == null) == (request.friendCode() == null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Give either a playerId or a friendCode.");
        }
        Player player = playerService.forToken(token);
        return request.playerId() != null
                ? requestService.send(player, request.playerId())
                : requestService.sendByCode(player, request.friendCode());
    }

    /** Accepts the player's request. 403 without a Google sign-in, 404 if they haven't asked. */
    @PostMapping("/requests/{playerId}/accept")
    public Friend accept(@AuthenticationPrincipal Jwt token, @PathVariable long playerId) {
        return requestService.accept(playerService.forToken(token), playerId);
    }

    /** Declines the player's request, or cancels the one sent to them. 204, also if there's none. */
    @DeleteMapping("/requests/{playerId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeRequest(@AuthenticationPrincipal Jwt token, @PathVariable long playerId) {
        requestService.remove(playerService.forToken(token), playerId);
    }

    /** People the player may know: friends of their friends, most in common first. */
    @GetMapping("/suggestions")
    public List<Suggestion> suggestions(@AuthenticationPrincipal Jwt token) {
        return requestService.suggestions(playerService.forToken(token));
    }

    /** Removes a friend, for both players. */
    @DeleteMapping("/{friendId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@AuthenticationPrincipal Jwt token, @PathVariable long friendId) {
        friendService.remove(playerService.forToken(token), friendId);
    }
}
