package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Context;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesPass;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Stuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Why;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Finds where the player got stuck (see {@link Stuck}). */
final class StuckFinder {

    /**
     * @param stuck       where they got stuck, longest first
     * @param thresholdMs a find this slow, a digit, counts as being stuck
     */
    record Result(List<Stuck> stuck, long thresholdMs) {
    }

    /** The player's own digits found together: {@code digits} moves in a row, from index {@code first}. */
    private record Find(int first, int digits) {
    }

    private StuckFinder() {
    }

    /**
     * @param moves    the moves, already judged (see {@link MoveJudge})
     * @param boards   the board before each move
     * @param notStuck the times of moves the player said they weren't stuck before
     */
    static Result find(List<Analyzed> moves, List<PlayerBoard> boards, List<NotesPass> notesPasses, Set<Long> notStuck) {
        long[] thinks = thinks(moves, notesPasses);
        List<Find> finds = finds(moves, thinks);
        long threshold = threshold(finds, thinks);

        Map<Integer, Integer> slowFinds = new HashMap<>();
        for (Find f : finds) if (msPerDigit(f, thinks) >= threshold) slowFinds.put(f.first(), f.digits());
        List<Stuck> stuck = new ArrayList<>();
        for (int i = 0; i < moves.size(); i++) {
            Analyzed m = moves.get(i);
            Placement p = m.placement();
            Unstuck unstuck = null;
            if (m.correct() && !p.isErase() && m.hintSteps() > 0) unstuck = Unstuck.HINT;
            else if (slowFinds.containsKey(i)) unstuck = Unstuck.FOUND;
            else if (m.mistake() != null && m.mistake().why() == Why.GUESS && thinks[i] >= threshold) unstuck = Unstuck.GUESS;
            if (unstuck == null || notStuck.contains(p.t())) continue;
            Context then = PlayerBoard.offered(boards.get(i).withoutNotes());
            stuck.add(new Stuck(i, thinks[i], unstuck, then.easiest(), then.options() == 0, slowFinds.getOrDefault(i, 1)));
        }
        stuck.sort(Comparator.comparingLong(Stuck::thinkMs).reversed().thenComparingInt(Stuck::move));
        return new Result(List.copyOf(stuck), threshold);
    }

    /** Each move's think, less any notes pass before it. */
    private static long[] thinks(List<Analyzed> moves, List<NotesPass> notesPasses) {
        long[] thinks = moves.stream().mapToLong(Analyzed::thinkMs).toArray();
        for (NotesPass pass : notesPasses) thinks[pass.move()] = Math.max(0, thinks[pass.move()] - pass.ms());
        return thinks;
    }

    /** The player's own digits in finds: one written within {@link SolveComparison#BURST_MS} of the one before (also their own) was found with it. */
    private static List<Find> finds(List<Analyzed> moves, long[] thinks) {
        List<Find> finds = new ArrayList<>();
        for (int i = 0; i < moves.size(); i++) {
            if (!ownDigit(moves.get(i))) continue;
            Find latest = finds.isEmpty() ? null : finds.getLast();
            if (latest != null && latest.first() + latest.digits() == i && thinks[i] < SolveComparison.BURST_MS) {
                finds.set(finds.size() - 1, new Find(latest.first(), latest.digits() + 1));
            } else {
                finds.add(new Find(i, 1));
            }
        }
        return finds;
    }

    /** A correct digit new to the board that the player found on their own: no hint, not written again. */
    private static boolean ownDigit(Analyzed m) {
        boolean rewrite = m.technique() == null && m.direct();
        return m.correct() && !m.placement().isErase() && !rewrite && m.hintSteps() == 0;
    }

    /** {@link SolveComparison#TIP_FACTOR} times the player's usual (median) time a digit, and at least {@link SolveComparison#TIP_MIN_MS}. */
    private static long threshold(List<Find> finds, long[] thinks) {
        long[] paces = finds.stream().mapToLong(f -> msPerDigit(f, thinks)).sorted().toArray();
        long usual = paces.length == 0 ? 0 : paces[paces.length / 2];
        return Math.max(SolveComparison.TIP_MIN_MS, SolveComparison.TIP_FACTOR * usual);
    }

    /** The think before a find, shared among its digits. */
    private static long msPerDigit(Find find, long[] thinks) {
        return thinks[find.first()] / find.digits();
    }
}
