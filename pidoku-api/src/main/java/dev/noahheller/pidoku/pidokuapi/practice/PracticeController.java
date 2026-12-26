package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.Strategies;
import dev.noahheller.pidoku.pidokuapi.player.PlayerService;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.UnknownStrategyException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Practice;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Result;
import dev.noahheller.pidoku.pidokuapi.puzzle.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

import java.util.List;

/**
 * Practice mode (see {@link PracticeService}). Every endpoint needs a Firebase ID token.
 * Techniques are named as the engine names them, e.g. {@code NAKED_PAIR}; an unknown name is a 400.
 */
@RestController
@RequestMapping("/api/practice")
public class PracticeController {

    private final PracticeService practiceService;
    private final PlayerService playerService;

    public PracticeController(PracticeService practiceService, PlayerService playerService) {
        this.practiceService = practiceService;
        this.playerService = playerService;
    }

    public record StartRequest(@NotNull String strategy) {
    }

    /**
     * An answer: either a digit for a cell ({@code cell} and {@code digit}), or candidates to
     * remove ({@code eliminations}), not both.
     */
    public record AnswerRequest(Integer cell, Integer digit,
                                @Size(max = Grids.MAX_CELLS) List<@NotNull CandidateRef> eliminations) {
    }

    /** Which hint to show: 1 or 2 (see PracticeService.HINTS). */
    public record HintRequest(@NotNull Integer level) {
    }

    /** Every technique with the player's progress at it, and how many free drills they have left. */
    @GetMapping
    public Practice practice(@AuthenticationPrincipal Jwt token) {
        return practiceService.practice(playerService.forToken(token));
    }

    /**
     * A drill of the technique: the player's unfinished one if they have one, else a new one. 403
     * until the player has finished the technique's lesson; 429 with {@code nextDrillAt} when a
     * player without a supporter badge has used their free drills; 404 if there are no drills of
     * the technique yet.
     */
    @PostMapping("/drills")
    public PracticeResponses.Drill start(@AuthenticationPrincipal Jwt token, @Valid @RequestBody StartRequest request) {
        return practiceService.start(playerService.forToken(token), strategy(request.strategy()));
    }

    /**
     * Grades an answer. {@code verdict} is {@code CORRECT} (with the move's explanation, and the
     * drill finished), {@code NOT_THIS_TECHNIQUE} or {@code WRONG}. 409 if the drill is already
     * finished; 400 if the answer doesn't fit the board.
     */
    @PostMapping("/drills/{id}/answer")
    public Result answer(@AuthenticationPrincipal Jwt token, @PathVariable long id,
                         @Valid @RequestBody AnswerRequest request) {
        return practiceService.answer(playerService.forToken(token), id,
                request.cell(), request.digit(), request.eliminations());
    }

    /**
     * A hint: records how many the player has looked at and returns the move they point toward. A
     * drill solved after a hint doesn't count as first try. 409 if finished; 400 for a level other
     * than 1 or 2.
     */
    @PostMapping("/drills/{id}/hint")
    public PracticeResponses.Hint hint(@AuthenticationPrincipal Jwt token, @PathVariable long id,
                                       @Valid @RequestBody HintRequest request) {
        return practiceService.hint(playerService.forToken(token), id, request.level());
    }

    /** Gives up on a drill: finishes it and returns the move to learn from. */
    @PostMapping("/drills/{id}/reveal")
    public Result reveal(@AuthenticationPrincipal Jwt token, @PathVariable long id) {
        return practiceService.reveal(playerService.forToken(token), id);
    }

    /**
     * The technique's combo lesson (an example and three boards, each the technique then the single
     * it leaves), for supporters. 403 for anyone else; 404 if the technique has none.
     */
    @GetMapping("/combos/{strategy}")
    public JsonNode combo(@AuthenticationPrincipal Jwt token, @PathVariable String strategy) {
        return practiceService.combo(playerService.forToken(token), strategy(strategy));
    }

    /** Marks the technique's combo lesson finished. 204; 403 and 404 as for getting it. */
    @PutMapping("/combos/{strategy}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void completeCombo(@AuthenticationPrincipal Jwt token, @PathVariable String strategy) {
        practiceService.completeCombo(playerService.forToken(token), strategy(strategy));
    }

    /** Marks the technique's lesson finished. 204; doing it again changes nothing. */
    @PutMapping("/lessons/{strategy}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void completeLesson(@AuthenticationPrincipal Jwt token, @PathVariable String strategy) {
        practiceService.completeLesson(playerService.forToken(token), strategy(strategy));
    }

    /** @throws UnknownStrategyException if the engine has no technique with this name */
    private static StrategyEnum strategy(String name) {
        return Strategies.find(name).orElseThrow(() -> new UnknownStrategyException(name));
    }
}
