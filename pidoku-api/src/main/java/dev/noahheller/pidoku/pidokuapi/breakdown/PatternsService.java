package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.breakdown.PlayerPatterns.Example;
import dev.noahheller.pidoku.pidokuapi.breakdown.PlayerPatterns.Technique;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService.KeptSolve;
import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.PlayerLog;
import dev.noahheller.pidokuengine.comparison.SolveComparison;
import dev.noahheller.pidokuengine.comparison.SolvePatterns;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * "Your patterns": what a supporter's kept solves say about them, together. Each is set against the
 * solver as its own breakdown is ({@link SolveComparison}), and {@link SolvePatterns} adds them up.
 *
 * <p>Worked out per request and never stored. The solves are read in one query, and the connection
 * is given back before the analysis starts.
 */
@Service
public class PatternsService {

    /** The latest solves looked at, at most: enough for any pattern there is, and what someone did a year ago says little about now. */
    static final int MAX_SOLVES = 100;
    /** Time allowed for all of them; each still gets {@link BreakdownService#COMPARISON_BUDGET} at most. */
    static final Duration BUDGET = Duration.ofMillis(1_500);

    private final SolveLogService solveLogs;
    private final Clock clock;

    public PatternsService(SolveLogService solveLogs, Clock clock) {
        this.solveLogs = solveLogs;
        this.clock = clock;
    }

    /** @throws SupportersOnlyException if the player isn't a supporter */
    public PlayerPatterns forPlayer(Player player) {
        return forPlayer(player, BUDGET);
    }

    PlayerPatterns forPlayer(Player player, Duration budget) {
        if (!player.isSupporter(clock.instant())) throw new SupportersOnlyException();
        List<KeptSolve> kept = solveLogs.recent(player, MAX_SOLVES);
        List<KeptSolve> known = kept.stream().filter(k -> k.log().marks().notesKnown()).toList();

        long deadline = System.nanoTime() + budget.toNanos();
        List<SolvePatterns.Solve> solves = new ArrayList<>(known.size());
        for (KeptSolve k : known) {
            Duration left = Duration.ofNanos(deadline - System.nanoTime());
            if (!left.isPositive()) break;
            boolean cutShort = left.compareTo(BreakdownService.COMPARISON_BUDGET) < 0;
            SolveComparison comparison = compare(k, cutShort ? left : BreakdownService.COMPARISON_BUDGET);
            // Out of time for all of them partway through this one: it wasn't read.
            if (cutShort && !comparison.withinBudget()) break;
            solves.add(read(k, comparison));
        }
        SolvePatterns patterns = SolvePatterns.of(solves);
        return new PlayerPatterns(solves.size(), kept.size() - known.size(), known.size() - solves.size(), patterns.enough(),
                patterns.wins().stream().map(t -> technique(t, known)).toList(),
                patterns.heldUpBy().stream().map(t -> technique(t, known)).toList());
    }

    private static SolveComparison compare(KeptSolve k, Duration budget) {
        PlayerLog played = PlayerLog.of(k.log().placements())
                .withHints(k.log().hints())
                .withKnownPasses(k.log().marks().notesPasses())
                .withNotStuck(k.log().marks().notStuck());
        return SolveComparison.of(new PidokuRules(k.size()), Grids.toGrid(k.givens(), k.size()), Grids.toGrid(k.solution(), k.size()),
                played, budget);
    }

    private static SolvePatterns.Solve read(KeptSolve k, SolveComparison comparison) {
        // Auto notes fills the board in one go, which leaves no notes pass, but it's the same way of playing.
        boolean filledInNotes = k.autoNotes() || !k.log().marks().notesPasses().isEmpty();
        return SolvePatterns.Solve.of(new SolvePatterns.Group(k.difficulty().name(), filledInNotes), k.log().placements(), comparison);
    }

    private static Technique technique(SolvePatterns.Technique t, List<KeptSolve> solves) {
        List<Example> examples = t.examples().stream()
                .map(solves::get)
                .map(k -> new Example(k.shareCode(), k.difficulty(), k.completedAt()))
                .toList();
        return new Technique(t.strategy().name(), t.times(), t.heldUp(), t.own(), t.puzzles(), t.elsewhere(), examples);
    }

    /** Patterns are a thank-you for supporters, and only their solves are kept. 403. */
    static class SupportersOnlyException extends ApiException {

        SupportersOnlyException() {
            super(HttpStatus.FORBIDDEN, "Your patterns are a thank-you for supporters.");
        }
    }
}
