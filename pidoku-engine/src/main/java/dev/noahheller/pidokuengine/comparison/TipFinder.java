package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Tip;
import dev.noahheller.pidokuengine.explain.MoveExplainer;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import dev.noahheller.pidokuengine.utils.ArrayUtils;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Finds the easiest move open where the player was stuck, whichever way they got going again (see {@link Tip}). */
final class TipFinder {

    private TipFinder() {
    }

    /**
     * At most {@link SolveComparison#MAX_TIPS}, in the order of {@code stuck}.
     *
     * @param stuck  where the player got stuck, longest first
     * @param boards the board before each move
     */
    static List<Tip> find(List<Stuck> stuck, List<Analyzed> moves, List<PlayerBoard> boards) {
        List<Tip> tips = new ArrayList<>();
        Set<Move> given = new HashSet<>();
        for (Stuck s : stuck) {
            if (tips.size() == SolveComparison.MAX_TIPS) break;
            int i = s.move();
            PlayerBoard board = boards.get(i);
            SolverSearchState state = board.asNoted();
            Optional<NextMove> easiest = HumanPidokuSolver.nextMove(state);
            // The board already has what their notes leave out, except in a cell whose notes leave
            // out its own digit (see PlayerBoard.asNoted). An elimination only those cells need is one
            // they had made too. Never before a digit after a hint: that elimination can be the hint's.
            int skipped = 0;
            while (easiest.isPresent() && !easiest.get().move().isPlacement() && moves.get(i).hintSteps() == 0
                    && skipped < SolveComparison.MAX_TIP_MOVES - 1
                    && MoveJudge.shown(board, easiest.get().move().getEliminations()) == MoveJudge.Shown.YES) {
                easiest.get().move().applyTo(state);
                easiest = HumanPidokuSolver.nextMove(state);
                skipped++;
            }
            // The same move twice (two long thinks with nothing found between, or a wrong digit and
            // then the right one) is one tip, on the longest.
            if (easiest.isEmpty() || !given.add(easiest.get().move())) continue;
            List<Tip> route = route(i, moves.get(i), easiest.get(), state);
            Tip first = route.getFirst();
            tips.add(new Tip(i, first.strategy(), first.explanation(), first.options(), first.notes(), first.sameCell(), first.easier(),
                    route.subList(1, route.size()), first.board(), first.answers(), skipped));
        }
        return tips;
    }

    /** The easiest move, then the solver's moves after it up to a digit, each made on {@code state} before the next. */
    private static List<Tip> route(int i, Analyzed move, NextMove easiest, SolverSearchState state) {
        List<Tip> route = new ArrayList<>();
        Optional<NextMove> next = Optional.of(easiest);
        while (next.isPresent() && route.size() < SolveComparison.MAX_TIP_MOVES) {
            route.add(tipAt(i, move, next.get(), state));
            if (next.get().move().isPlacement()) break;
            next.get().move().applyTo(state);
            next = HumanPidokuSolver.nextMove(state);
        }
        return route;
    }

    /** One move of a tip before the player's digit {@code move} (index {@code i}), on the board as it stands. */
    private static Tip tipAt(int i, Analyzed move, NextMove next, SolverSearchState state) {
        PidokuRules rules = state.getRules();
        Placement p = move.placement();
        boolean placement = next.move().isPlacement();
        boolean sameCell = placement && next.move().getValue() == p.digit()
                && next.move().getPosition().index(rules.getSize()) == p.cell();
        boolean easier = move.correct() && !sameCell && move.technique() != null
                && RouteFinder.BY_DIFFICULTY.compare(next.strategy(), move.technique()) < 0;
        int[][] digits = state.toArray();
        int[] notes = SearchUtils.notesOf(state);
        boolean needsNotes = !placement || !Arrays.equals(notes, SearchUtils.notesOf(SolverSearchState.from(rules, digits)));
        return new Tip(i, next.strategy(), MoveExplainer.explain(next.strategy(), next.move(), state), next.options(),
                needsNotes ? notes : null, sameCell, easier, List.of(), ArrayUtils.flatten(digits), answers(next, state), 0);
    }

    /** Any single finds a digit; an elimination is found by any move its technique makes. */
    private static List<Move> answers(NextMove next, SolverSearchState state) {
        List<Move> answers = new ArrayList<>();
        for (StrategyEnum strategy : StrategyEnum.values()) {
            boolean counts = next.move().isPlacement() ? strategy.placesDigits() : strategy == next.strategy();
            if (counts) answers.addAll(strategy.getStrategy().findAll(state));
        }
        return answers;
    }
}
