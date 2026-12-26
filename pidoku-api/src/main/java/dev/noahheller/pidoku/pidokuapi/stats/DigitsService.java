package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService.KeptSolve;
import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.comparison.SolvePace;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.util.Arrays;
import java.util.List;

/**
 * The digits of a supporter's kept solves for the Lab ({@link PlayerDigits}): the same solves "Your
 * patterns" goes by (each puzzle's first, no races). Worked out per request and never stored.
 */
@Service
public class DigitsService {

    /** The latest solves looked at, at most. */
    static final int MAX_SOLVES = 100;

    private final SolveLogService solveLogs;
    private final Clock clock;

    public DigitsService(SolveLogService solveLogs, Clock clock) {
        this.solveLogs = solveLogs;
        this.clock = clock;
    }

    /** @throws SupportersOnlyException if the player isn't a supporter */
    public PlayerDigits forPlayer(Player player) {
        if (!player.isSupporter(clock.instant())) throw new SupportersOnlyException();
        return new PlayerDigits(solveLogs.recent(player, MAX_SOLVES).stream().map(DigitsService::read).toList());
    }

    private static PlayerDigits.Solve read(KeptSolve k) {
        boolean notesKnown = k.log().marks().notesKnown();
        List<NotesSpan> notes = notesKnown ? k.log().marks().notesPasses() : List.of();
        SolvePace pace = SolvePace.of(k.givens(), k.solution(), k.log().placements(), k.log().hints(), notes);
        // Not List.of: a pace can be null.
        List<List<Long>> moves = pace.digits().stream()
                .map(d -> Arrays.asList(d.t(), (long) d.cell(), (long) d.digit(), d.paceMs()))
                .toList();
        return new PlayerDigits.Solve(k.difficulty(), k.completedAt(), k.size(), notesKnown, pace.complete(), moves);
    }

    /** The Lab is a thank-you for supporters, and only their solves are kept. 403. */
    static class SupportersOnlyException extends ApiException {

        SupportersOnlyException() {
            super(HttpStatus.FORBIDDEN, "The Lab is a thank-you for supporters.");
        }
    }
}
