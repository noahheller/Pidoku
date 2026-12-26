package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.attempt.AttemptRepository;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.UnitRef;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Answer;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Before;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Check;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Mistake;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.NotesPass;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Step;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Stuck;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.StuckMoment;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Technique;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Think;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Tip;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.YourMove;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Yours;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses;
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
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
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
        return work(player, shareCode, null, null, null, null, null);
    }

    /**
     * The breakdown, with the solve sent set against it. When that's the solve kept for a supporter,
     * what it says of when they filled in notes and where they weren't stuck is kept with it, so
     * another device judges it the same ({@link SolveLogService#mark}).
     *
     * @param placements the player's solve as their browser recorded it ({@code [t, cell, digit]}
     *                   each), or null. Without one (or with one that doesn't check out), a
     *                   supporter's kept log is used
     * @param hints      when they took hint steps; may be null
     * @param notes      the player's notes as they changed ({@code [t, cell, mask]} each), with a log
     *                   sent: empty when they took none, null when they aren't all there. Used for this
     *                   answer only, never kept, and dropped if they don't check out
     * @param notStuck   the times of moves the player says they weren't stuck before (in the log sent or
     *                   the kept one), added to the kept ones; may be null
     * @param takenBack  the times of any they take back; may be null. Both are changes rather than the
     *                   whole list, so a device that hasn't seen another's marks can't undo them
     * @throws dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleNotFoundException for an unknown share code
     * @throws NotSolvedException if the player hasn't solved the puzzle
     */
    public PuzzleBreakdown compare(Player player, String shareCode, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                                   List<Long> notStuck, List<Long> takenBack) {
        return work(player, shareCode, placements, hints, notes, notStuck, takenBack);
    }

    private PuzzleBreakdown work(Player player, String shareCode, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                                 List<Long> notStuck, List<Long> takenBack) {
        Puzzle puzzle = puzzleService.byShareCode(shareCode);
        if (!attempts.existsCompleted(player, puzzle.getId())) throw new NotSolvedException();

        int size = puzzle.getSize();
        int[] givens = Grids.toCells(puzzle.getGivens());
        SolveWalkthrough walk = SolveWalkthrough.of(new PidokuRules(size), Grids.toGrid(givens, size));
        List<Technique> techniques = walk.useCounts().entrySet().stream()
                .map(e -> new Technique(e.getKey().name(), e.getKey().getTier().name(), e.getValue()))
                .toList();
        boolean supporter = player.isSupporter(clock.instant());
        List<Step> steps = supporter
                ? walk.steps().stream()
                        .map(s -> Step.of(PracticeResponses.Step.from(s.explanation(), size), s.key(), s.options(), s.notes()))
                        .toList()
                : null;
        return new PuzzleBreakdown(puzzle.getShareCode(), puzzle.getDifficulty(), size, givens,
                hardest(walk).map(StrategyEnum::name).orElse(null), walk.steps().size(), walk.bottlenecks(),
                techniques, walk.hardestIndex(), supporter, steps, yours(player, puzzle, supporter, placements, hints, notes, notStuck, takenBack));
    }

    /** The player's solve against the solver's, from the log sent or a supporter's kept one; null with neither. */
    private Yours yours(Player player, Puzzle puzzle, boolean supporter, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                        List<Long> notStuck, List<Long> takenBack) {
        Optional<SolveLog> sent = placements == null ? Optional.empty() : SolveLog.parse(placements, hints, puzzle);
        // The notes only go with the log they came with: a kept log has none, only when they were filled in.
        Optional<List<NoteEdit>> noteEdits = sent.isPresent() ? noteEdits(notes, puzzle.getSize()) : Optional.empty();
        String source = sent.isPresent() ? "device" : "account";
        Optional<SolveLog> kept = supporter ? solveLogs.latest(player, puzzle) : Optional.empty();
        Optional<SolveLog> log = sent.or(() -> kept);
        if (log.isEmpty()) return null;
        // The kept marks are about the kept solve only: this browser's may be another.
        boolean isKept = kept.isPresent() && kept.get().sameSolve(log.get());
        Marks marks = isKept ? kept.get().marks() : Marks.UNKNOWN;
        List<Long> added = marked(notStuck, log.get()), removed = marked(takenBack, log.get());
        List<Long> said = Stream.concat(marks.notStuck().stream(), added.stream()).filter(t -> !removed.contains(t)).distinct().sorted().toList();

        int size = puzzle.getSize();
        int[] givens = Grids.toCells(puzzle.getGivens());
        PlayerLog played = PlayerLog.of(log.get().placements())
                .withHints(log.get().hints())
                .withNotes(noteEdits.orElse(List.of()))
                .withKnownPasses(marks.notesKnown() ? marks.notesPasses() : List.of())
                .withNotStuck(said);
        SolveComparison comparison = SolveComparison.of(new PidokuRules(size), Grids.toGrid(givens, size),
                Grids.toGrid(Grids.toCells(puzzle.getSolution()), size), played, COMPARISON_BUDGET);
        // Only what this request told us, and only what's new of it.
        List<NotesSpan> spans = noteEdits.isEmpty() ? null
                : comparison.notesPasses().stream().map(np -> new NotesSpan(np.from(), np.to())).toList();
        if (spans != null && spans.equals(marks.notesPasses())) spans = null;
        if (isKept && (spans != null || !added.isEmpty() || !removed.isEmpty())) isKept = solveLogs.mark(player, puzzle, log.get(), spans, added, removed);

        Set<Integer> covered = new HashSet<>();
        Analyzed longest = null;
        for (Analyzed move : comparison.moves()) {
            if (!move.correct()) continue;
            covered.add(move.placement().cell());
            // A digit after a hint isn't a think of the player's own.
            if (move.hintSteps() > 0) continue;
            if (longest == null || move.thinkMs() > longest.thinkMs()) longest = move;
        }
        long empty = Arrays.stream(givens).filter(v -> v == PidokuRules.EMPTY).count();
        Think think = longest == null ? null : new Think(longest.placement().t(), longest.thinkMs(), longest.placement().cell(),
                name(longest.technique()), longest.direct());
        List<YourMove> moves = supporter
                ? comparison.moves().stream()
                        .map(m -> new YourMove(m.placement().t(), m.placement().cell(), m.placement().digit(), m.correct(),
                                name(m.technique()), m.direct(), m.thinkMs(), name(m.placedBy()),
                                m.found().stream().map(StrategyEnum::name).toList(),
                                m.removed().stream().map(cs -> cs.stream().map(c -> candidate(c, size)).toList()).toList(),
                                m.hintSteps(), before(m.before()), m.cheapest(), check(m), mistake(m.mistake())))
                        .toList()
                : null;
        // A digit of the player's own, or one that came with a hint or was wrong: an older page takes any in tips for their own.
        List<Tip> tips = supporter ? tips(comparison, size, true) : null;
        List<Tip> otherTips = supporter ? tips(comparison, size, false) : null;
        List<NotesPass> passes = supporter
                ? comparison.notesPasses().stream().map(np -> new NotesPass(np.move(), np.from(), np.to())).toList()
                : null;
        return new Yours(source, covered.size() < empty, comparison.withinBudget(), think, stuck(comparison, supporter), moves,
                supporter ? log.get().hints() : null, tips, passes, supporter ? said : null, isKept,
                noteEdits.isPresent() || marks.notesKnown(), otherTips);
    }

    /** The tips at the moments the player found the way on from themselves ({@code found}), or at the others. */
    private static List<Tip> tips(SolveComparison comparison, int size, boolean found) {
        Set<Integer> foundAt = comparison.stuck().stream().filter(st -> st.unstuck() == Unstuck.FOUND).map(SolveComparison.Stuck::move)
                .collect(Collectors.toSet());
        return comparison.tips().stream().filter(t -> foundAt.contains(t.move()) == found).map(t -> tip(t, size)).toList();
    }

    /** The most "not stuck" times taken: one per move at most, and a log has no more placements than this. */
    static final int MAX_NOT_STUCK = 400;

    /** The times sent, those that are a digit's in this solve; none if there are too many or one is missing. */
    static List<Long> marked(List<Long> times, SolveLog log) {
        if (times == null || times.size() > MAX_NOT_STUCK || times.stream().anyMatch(Objects::isNull)) return List.of();
        return log.digitTimes(times);
    }

    private static Stuck stuck(SolveComparison comparison, boolean supporter) {
        List<StuckMoment> moments = comparison.stuck().stream().map(st -> {
            Placement p = comparison.moves().get(st.move()).placement();
            return new StuckMoment(st.move(), p.t(), p.cell(), st.thinkMs(), st.unstuck().name().toLowerCase(Locale.ROOT), name(st.wayOn()),
                    st.elimination(), st.digits());
        }).toList();
        int eliminations = (int) moments.stream().filter(StuckMoment::elimination).count();
        return new Stuck(moments.size(), eliminations, moments.isEmpty() ? null : moments.getFirst(), supporter ? moments : null,
                comparison.stuckAtMs());
    }

    private static Tip tip(SolveComparison.Tip t, int size) {
        return new Tip(t.move(), t.sameCell(), t.easier(),
                Step.of(PracticeResponses.Step.from(t.explanation(), size), false, t.options(), t.notes()),
                t.then().stream().map(next -> tip(next, size)).toList(), t.board(),
                t.answers().stream().map(m -> answer(m, size)).toList(), t.skipped());
    }

    private static Answer answer(Move move, int size) {
        if (move.isPlacement()) {
            return new Answer(move.getPosition().getRow() * size + move.getPosition().getCol(), move.getValue(), null);
        }
        return new Answer(null, null, move.getEliminations().stream().map(c -> candidate(c, size)).toList());
    }

    private static Before before(SolveComparison.Context context) {
        if (context == null) return null;
        return new Before(name(context.easiest()), context.cell() < 0 ? null : context.cell(),
                context.cell() < 0 ? null : context.digit(), context.options());
    }

    private static Check check(Analyzed move) {
        if (!move.correct() || move.placement().isErase()) return null;
        SolveComparison.NotesCheck check = move.check();
        return new Check(check.credited().stream().map(StrategyEnum::name).toList(), name(check.unshown()),
                check.tried() == PidokuRules.EMPTY ? null : check.tried());
    }

    private static Mistake mistake(SolveComparison.Mistake mistake) {
        if (mistake == null) return null;
        Unit clash = mistake.clash();
        return new Mistake(mistake.why().name().toLowerCase(Locale.ROOT),
                clash == null ? null : new UnitRef(clash.type().name().toLowerCase(Locale.ROOT), clash.index()), mistake.againstNotes());
    }

    /** The most note changes taken: the browser's log holds no more events than this. */
    static final int MAX_NOTE_EDITS = 4_000;

    /**
     * The notes sent, checked: in time order, cells on the board, candidates among its digits, at
     * most {@link #MAX_NOTE_EDITS}. An empty list is a player who took none. Any that doesn't check
     * out drops them all, as if they weren't sent (empty): the comparison then goes by the digits,
     * and when they filled in notes isn't known.
     */
    static Optional<List<NoteEdit>> noteEdits(List<List<Long>> notes, int size) {
        if (notes == null || notes.size() > MAX_NOTE_EDITS) return Optional.empty();
        PidokuRules rules = new PidokuRules(size);
        int allowed = 0;
        for (int d : rules.getUniqueDigits()) allowed |= 1 << d;
        List<NoteEdit> edits = new ArrayList<>(notes.size());
        long last = 0;
        for (List<Long> n : notes) {
            if (n == null || n.size() != 3 || n.get(0) == null || n.get(1) == null || n.get(2) == null) return Optional.empty();
            long t = n.get(0), cell = n.get(1), mask = n.get(2);
            if (t < last || cell < 0 || cell >= (long) size * size || mask < 0 || (mask & ~allowed) != 0) return Optional.empty();
            last = t;
            edits.add(new NoteEdit(t, (int) cell, (int) mask));
        }
        return Optional.of(edits);
    }

    private static CandidateRef candidate(Candidate c, int size) {
        return new CandidateRef(c.position().getRow() * size + c.position().getCol(), c.value());
    }

    private static String name(StrategyEnum strategy) {
        return strategy == null ? null : strategy.name();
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
