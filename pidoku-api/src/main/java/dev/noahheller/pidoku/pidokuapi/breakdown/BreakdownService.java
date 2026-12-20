package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.attempt.AttemptRepository;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Answer;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Before;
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
import dev.noahheller.pidoku.pidokuapi.solvelog.SolveLogService;
import dev.noahheller.pidoku.pidokuapi.web.ApiException;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.SolveComparison;
import dev.noahheller.pidokuengine.explain.SolveComparison.Analysed;
import dev.noahheller.pidokuengine.explain.SolveComparison.NoteEdit;
import dev.noahheller.pidokuengine.explain.SolveComparison.Placement;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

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
 */
@Service
public class BreakdownService {

    /** Time allowed for labelling the player's harder digits; the singles are always labelled. */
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
     * @param placements the player's solve as their browser recorded it ({@code [t, cell, digit]}
     *                   each), or null. Without one (or with one that doesn't check out), a
     *                   supporter's kept log is used
     * @param hints      when they took hint steps; may be null
     * @param notes      the player's notes as they changed ({@code [t, cell, mask]} each), with a log
     *                   sent; may be null. Used for this answer only, and dropped if they don't check out
     * @param notStuck   the times of moves the player said they weren't stuck before; may be null.
     *                   Used for this answer only (with the log sent or the kept one)
     * @throws dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleNotFoundException for an unknown share code
     * @throws NotSolvedException if the player hasn't solved the puzzle
     */
    @Transactional(readOnly = true)
    public PuzzleBreakdown breakdown(Player player, String shareCode, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                                     List<Long> notStuck) {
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
                techniques, walk.hardestIndex(), supporter, steps, yours(player, puzzle, supporter, placements, hints, notes, notStuck));
    }

    /** The player's solve against the solver's, from the log sent or a supporter's kept one; null with neither. */
    private Yours yours(Player player, Puzzle puzzle, boolean supporter, List<List<Long>> placements, List<Long> hints, List<List<Long>> notes,
                        List<Long> notStuck) {
        Optional<SolveLog> sent = placements == null ? Optional.empty() : SolveLog.parse(placements, hints, puzzle);
        // The notes only go with the log they came with: a kept log has none.
        List<NoteEdit> noteEdits = sent.isPresent() ? noteEdits(notes, puzzle.getSize()) : List.of();
        String source = sent.isPresent() ? "device" : "account";
        Optional<SolveLog> log = sent.isPresent() || !supporter ? sent : solveLogs.latest(player, puzzle);
        if (log.isEmpty()) return null;

        int size = puzzle.getSize();
        int[] givens = Grids.toCells(puzzle.getGivens());
        SolveComparison comparison = SolveComparison.of(new PidokuRules(size), Grids.toGrid(givens, size),
                Grids.toGrid(Grids.toCells(puzzle.getSolution()), size), log.get().placements(), log.get().hints(), noteEdits,
                notStuck(notStuck), COMPARISON_BUDGET);

        Set<Integer> covered = new HashSet<>();
        Analysed longest = null;
        for (Analysed move : comparison.moves()) {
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
                                m.hintSteps(), before(m.before()), m.cheapest()))
                        .toList()
                : null;
        List<Tip> tips = supporter ? comparison.tips().stream().map(t -> tip(t, size)).toList() : null;
        List<NotesPass> passes = supporter
                ? comparison.notesPasses().stream().map(np -> new NotesPass(np.move(), np.from(), np.to())).toList()
                : null;
        return new Yours(source, covered.size() < empty, comparison.withinBudget(), think, stuck(comparison, supporter), moves,
                supporter ? log.get().hints() : null, tips, passes);
    }

    /** The most "not stuck" times taken: one per move at most, and a log has no more placements than this. */
    static final int MAX_NOT_STUCK = 400;

    /** The times sent of moves the player said they weren't stuck before; none if there are too many or any is missing. */
    static List<Long> notStuck(List<Long> times) {
        if (times == null || times.size() > MAX_NOT_STUCK || times.stream().anyMatch(t -> t == null || t < 0)) return List.of();
        return List.copyOf(times);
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
                t.answers().stream().map(m -> answer(m, size)).toList());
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

    /** The most note changes taken: the browser's log holds no more events than this. */
    static final int MAX_NOTE_EDITS = 4_000;

    /**
     * The notes sent, checked: in time order, cells on the board, candidates among its digits, at
     * most {@link #MAX_NOTE_EDITS}. Any that doesn't check out drops them all: the comparison then
     * goes by the digits, as for a log without notes.
     */
    static List<NoteEdit> noteEdits(List<List<Long>> notes, int size) {
        if (notes == null || notes.isEmpty() || notes.size() > MAX_NOTE_EDITS) return List.of();
        PidokuRules rules = new PidokuRules(size);
        int allowed = 0;
        for (int d : rules.getUniqueDigits()) allowed |= 1 << d;
        List<NoteEdit> edits = new ArrayList<>(notes.size());
        long last = 0;
        for (List<Long> n : notes) {
            if (n == null || n.size() != 3 || n.get(0) == null || n.get(1) == null || n.get(2) == null) return List.of();
            long t = n.get(0), cell = n.get(1), mask = n.get(2);
            if (t < last || cell < 0 || cell >= (long) size * size || mask < 0 || (mask & ~allowed) != 0) return List.of();
            last = t;
            edits.add(new NoteEdit(t, (int) cell, (int) mask));
        }
        return edits;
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
