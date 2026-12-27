package dev.noahheller.pidoku.pidokuapi.breakdown;

import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Answer;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Before;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Check;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Mistake;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.NotesPass;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Step;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.StuckMoment;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Technique;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Think;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.Tip;
import dev.noahheller.pidoku.pidokuapi.breakdown.PuzzleBreakdown.YourMove;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses;
import dev.noahheller.pidoku.pidokuapi.puzzle.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.puzzle.UnitRef;
import dev.noahheller.pidoku.pidokuapi.web.ApiIds;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.explain.SolveWalkthrough;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Turns the engine's {@link SolveWalkthrough} and {@link SolveComparison} into what the API sends
 * (the fields are described in {@link PuzzleBreakdown}): techniques by name, positions as row-major
 * indices. Who gets to see which part is {@link BreakdownService}'s to say.
 *
 * @param size the board's size
 */
record BreakdownMapper(int size) {

    // --- The solver's route ----------------------------------------------------------------------

    static List<Technique> techniques(SolveWalkthrough walk) {
        return walk.useCounts().entrySet().stream()
                .map(e -> new Technique(e.getKey().name(), e.getKey().getTier().name(), e.getValue()))
                .toList();
    }

    List<Step> steps(SolveWalkthrough walk) {
        return walk.steps().stream()
                .map(s -> Step.of(PracticeResponses.Step.from(s.explanation(), size), s.key(), s.options(), s.notes()))
                .toList();
    }

    // --- The player's solve ----------------------------------------------------------------------

    List<YourMove> moves(SolveComparison comparison) {
        return comparison.moves().stream().map(this::move).toList();
    }

    private YourMove move(Analyzed move) {
        Placement placement = move.placement();
        return new YourMove(placement.t(), placement.cell(), placement.digit(), move.correct(), name(move.technique()),
                move.direct(), move.thinkMs(), name(move.placedBy()), names(move.found()),
                move.removed().stream().map(this::candidates).toList(), move.hintSteps(), before(move.before()),
                move.cheapest(), check(move), mistake(move.mistake()));
    }

    /** The correct digit the player took longest over, the first of equals; null if there's none. */
    static Think longestThink(SolveComparison comparison) {
        Analyzed longest = null;
        for (Analyzed move : comparison.moves()) {
            // A digit after a hint isn't a think of the player's own.
            boolean theirs = move.correct() && move.hintSteps() == 0;
            if (theirs && (longest == null || move.thinkMs() > longest.thinkMs())) {
                longest = move;
            }
        }
        return longest == null ? null : new Think(longest.placement().t(), longest.thinkMs(), longest.placement().cell(),
                name(longest.technique()), longest.direct());
    }

    static List<StuckMoment> stuckMoments(SolveComparison comparison) {
        return comparison.stuck().stream()
                .map(stuck -> {
                    Placement placement = comparison.moves().get(stuck.move()).placement();
                    return new StuckMoment(stuck.move(), placement.t(), placement.cell(), stuck.thinkMs(),
                            ApiIds.of(stuck.unstuck()), name(stuck.wayOn()), stuck.elimination(), stuck.digits());
                })
                .toList();
    }

    static List<NotesPass> notesPasses(SolveComparison comparison) {
        return comparison.notesPasses().stream().map(pass -> new NotesPass(pass.move(), pass.from(), pass.to())).toList();
    }

    /** @param found the tips at the moments the player found the way on from themselves, or else those at the others */
    List<Tip> tips(SolveComparison comparison, boolean found) {
        Set<Integer> foundAt = comparison.stuck().stream()
                .filter(stuck -> stuck.unstuck() == Unstuck.FOUND)
                .map(SolveComparison.Stuck::move)
                .collect(Collectors.toSet());
        return comparison.tips().stream().filter(tip -> foundAt.contains(tip.move()) == found).map(this::tip).toList();
    }

    private Tip tip(SolveComparison.Tip tip) {
        return new Tip(tip.move(), tip.sameCell(), tip.easier(),
                Step.of(PracticeResponses.Step.from(tip.explanation(), size), false, tip.options(), tip.notes()),
                tip.then().stream().map(this::tip).toList(), tip.board(), tip.answers().stream().map(this::answer).toList(),
                tip.skipped());
    }

    private Answer answer(Move move) {
        if (move.isPlacement()) {
            return new Answer(move.getPosition().index(size), move.getValue(), null);
        }
        return new Answer(null, null, candidates(move.getEliminations()));
    }

    private static Before before(SolveComparison.Context context) {
        if (context == null) {
            return null;
        }
        boolean fillsCell = context.cell() >= 0;
        return new Before(name(context.easiest()), fillsCell ? context.cell() : null, fillsCell ? context.digit() : null,
                context.options());
    }

    private static Check check(Analyzed move) {
        if (!move.correct() || move.placement().isErase()) {
            return null;
        }
        SolveComparison.NotesCheck check = move.check();
        return new Check(names(check.credited()), name(check.unshown()),
                check.tried() == PidokuRules.EMPTY ? null : check.tried());
    }

    private static Mistake mistake(SolveComparison.Mistake mistake) {
        if (mistake == null) {
            return null;
        }
        Unit clash = mistake.clash();
        return new Mistake(ApiIds.of(mistake.why()), clash == null ? null : UnitRef.of(clash), mistake.againstNotes());
    }

    // --- Names and positions ---------------------------------------------------------------------

    private List<CandidateRef> candidates(Collection<Move.Candidate> candidates) {
        return candidates.stream().map(c -> CandidateRef.of(c, size)).toList();
    }

    private static List<String> names(Collection<StrategyEnum> strategies) {
        return strategies.stream().map(StrategyEnum::name).toList();
    }

    private static String name(StrategyEnum strategy) {
        return strategy == null ? null : strategy.name();
    }
}
