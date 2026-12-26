package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.attempt.AttemptRepository;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Stuck;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.StuckMoment;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Yours;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLog.Marks;
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.PlayerLog;
import dev.noahheller.pidokuengine.comparison.SolveComparison;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesSpan;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * A puzzle's breakdown: the route the engine's human solver takes through it ({@link SolveWalkthrough}).
 * Only for a player who has solved the puzzle, so it's never a way to get one solved. The summary
 * (which techniques it needed) is for everyone who solved it; the steps are for supporters.
 *
 * <p>With a log of the player's own solve ({@link SolveLog}: sent by their browser, or kept for a
 * supporter), it also sets their digits against what the board needed ({@code yours}): their
 * longest think for anyone, every move for a supporter.
 *
 * <p>Worked out per request: one human solve and its explanations, a few milliseconds, plus the
 * comparison, which is held to {@link #COMPARISON_BUDGET}. Nothing like the seconds generation takes.
 * Not in a transaction, so that time isn't spent holding a database connection (there are 5): each
 * read, and {@link SolveLogService#mark}, is its own.
 */
@Service
public class BreakdownService {

    /** Time allowed for labeling the player's harder digits; the singles are always labeled. */
    static final Duration COMPARISON_BUDGET = Duration.ofMillis(300);

    private final PuzzleService puzzleService;
    private final AttemptRepository attempts;
    private final SolveLogService solveLogs;
    private final Clock clock;

    public BreakdownService(PuzzleService puzzleService, AttemptRepository attempts, SolveLogService solveLogs, Clock clock) {
        this.puzzleService = puzzleService;
        this.attempts = attempts;
        this.solveLogs = solveLogs;
        this.clock = clock;
    }

    /**
     * The breakdown, with a supporter's kept solve set against it. Changes nothing.
     *
     * @throws dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleNotFoundException for an unknown share code
     * @throws NotSolvedException if the player hasn't solved the puzzle
     */
    public PuzzleBreakdown breakdown(Player player, String shareCode) {
        return compare(player, shareCode, SolveSubmission.NOTHING);
    }

    /**
     * The breakdown, with the solve sent set against it. When that's the solve kept for a supporter,
     * what it says of when they filled in notes and where they weren't stuck is kept with it, so
     * another device judges it the same ({@link SolveLogService#mark}).
     *
     * @throws dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleNotFoundException for an unknown share code
     * @throws NotSolvedException if the player hasn't solved the puzzle
     */
    public PuzzleBreakdown compare(Player player, String shareCode, SolveSubmission sent) {
        Puzzle puzzle = puzzleService.byShareCode(shareCode);
        if (!attempts.existsCompleted(player, puzzle.getId())) {
            throw new NotSolvedException();
        }

        int size = puzzle.getSize();
        int[] givens = Grids.toCells(puzzle.getGivens());
        SolveWalkthrough walk = SolveWalkthrough.of(new PidokuRules(size), Grids.toGrid(givens, size));
        boolean supporter = player.isSupporter(clock.instant());
        return new PuzzleBreakdown(puzzle.getShareCode(), puzzle.getDifficulty(), size, givens,
                hardest(walk).map(StrategyEnum::name).orElse(null), walk.steps().size(), walk.bottlenecks(),
                BreakdownMapper.techniques(walk), walk.hardestIndex(), supporter,
                supporter ? new BreakdownMapper(size).steps(walk) : null, yours(player, puzzle, supporter, sent));
    }

    /** The player's solve against the solver's, from the log sent or a supporter's kept one; null with neither. */
    private Yours yours(Player player, Puzzle puzzle, boolean supporter, SolveSubmission sent) {
        Optional<SolveLog> fromDevice = sent.log(puzzle);
        Optional<SolveLog> kept = supporter ? solveLogs.latest(player, puzzle) : Optional.empty();
        SolveLog log = fromDevice.or(() -> kept).orElse(null);
        if (log == null) {
            return null;
        }

        // The notes only go with the log they came with: a kept log has none, only when they were filled in.
        Optional<List<NoteEdit>> noteEdits = fromDevice.isPresent() ? sent.noteEdits(puzzle.getSize()) : Optional.empty();
        // The kept marks are about the kept solve only: this browser's may be another.
        boolean isKept = kept.isPresent() && kept.get().sameSolve(log);
        Marks marks = isKept ? kept.get().marks() : Marks.UNKNOWN;
        List<Long> added = sent.notStuckIn(log);
        List<Long> removed = sent.takenBackIn(log);
        List<Long> notStuck = Stream.concat(marks.notStuck().stream(), added.stream())
                .filter(t -> !removed.contains(t)).distinct().sorted().toList();

        SolveComparison comparison = compare(puzzle, PlayerLog.of(log.placements())
                .withHints(log.hints())
                .withNotes(noteEdits.orElse(List.of()))
                .withKnownPasses(marks.notesKnown() ? marks.notesPasses() : List.of())
                .withNotStuck(notStuck));
        if (isKept) {
            // Only what this request told us, and only what's new of it.
            List<NotesSpan> passes = noteEdits.isEmpty() ? null : spans(comparison);
            if (Objects.equals(passes, marks.notesPasses())) {
                passes = null;
            }
            if (passes != null || !added.isEmpty() || !removed.isEmpty()) {
                isKept = solveLogs.mark(player, puzzle, log, passes, added, removed);
            }
        }

        BreakdownMapper mapper = new BreakdownMapper(puzzle.getSize());
        return new Yours(fromDevice.isPresent() ? "device" : "account", isPartial(comparison, puzzle), comparison.withinBudget(),
                BreakdownMapper.longestThink(comparison), stuck(comparison, supporter),
                supporter ? mapper.moves(comparison) : null,
                supporter ? log.hints() : null,
                // A digit of the player's own, or one that came with a hint or was wrong: an older page takes any in tips for their own.
                supporter ? mapper.tips(comparison, true) : null,
                supporter ? BreakdownMapper.notesPasses(comparison) : null,
                supporter ? notStuck : null, isKept, noteEdits.isPresent() || marks.notesKnown(),
                supporter ? mapper.tips(comparison, false) : null);
    }

    private static SolveComparison compare(Puzzle puzzle, PlayerLog played) {
        int size = puzzle.getSize();
        return SolveComparison.of(new PidokuRules(size), Grids.toGrid(Grids.toCells(puzzle.getGivens()), size),
                Grids.toGrid(Grids.toCells(puzzle.getSolution()), size), played, COMPARISON_BUDGET);
    }

    private static List<NotesSpan> spans(SolveComparison comparison) {
        return comparison.notesPasses().stream().map(pass -> new NotesSpan(pass.from(), pass.to())).toList();
    }

    /** Whether the log leaves cells out: part of the solve was on another device. */
    private static boolean isPartial(SolveComparison comparison, Puzzle puzzle) {
        long filled = comparison.moves().stream().filter(Analyzed::correct).map(move -> move.placement().cell()).distinct().count();
        return filled < puzzle.getGivens().length() - Grids.countClues(puzzle.getGivens());
    }

    /** How often and the longest for anyone; every time for a supporter. */
    private static Stuck stuck(SolveComparison comparison, boolean supporter) {
        List<StuckMoment> moments = BreakdownMapper.stuckMoments(comparison);
        int eliminations = (int) moments.stream().filter(StuckMoment::elimination).count();
        return new Stuck(moments.size(), eliminations, moments.isEmpty() ? null : moments.getFirst(), supporter ? moments : null,
                comparison.stuckAtMs());
    }

    /** The hardest technique used, as the difficulty rating names it: highest tier, then highest cost. */
    private static Optional<StrategyEnum> hardest(SolveWalkthrough walk) {
        return walk.useCounts().keySet().stream()
                .max(Comparator.comparing(StrategyEnum::getTier).thenComparingDouble(StrategyEnum::getCost));
    }

    /** The player hasn't solved the puzzle yet. 403. */
    static class NotSolvedException extends ApiException {

        NotSolvedException() {
            super(HttpStatus.FORBIDDEN, "Solve the puzzle to see how it breaks down.");
        }
    }
}
