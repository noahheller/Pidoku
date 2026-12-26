package dev.noahheller.pidokuengine.comparison;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Mistake;
import dev.noahheller.pidokuengine.comparison.SolveComparison.NotesCheck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Placement;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Why;
import dev.noahheller.pidokuengine.searching.Unit;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Judges what the player's notes back up of each correct digit ({@link NotesCheck}) and why each
 * wrong one was wrong ({@link Mistake}). It runs no solver, so it judges moves past the budget too.
 */
final class MoveJudge {

    /** Whether the player's notes show an elimination, still hold something it removes, or can't tell. */
    enum Shown {
        YES, NO, UNKNOWN
    }

    /** An elimination the player's notes haven't shown yet. */
    private record Uncredited(StrategyEnum strategy, List<Candidate> removed) {
    }

    private List<Uncredited> pending = List.of();
    /** The last digit written in each cell. */
    private final Map<Integer, Analyzed> last = new HashMap<>();

    private MoveJudge() {
    }

    /**
     * The moves with their checks and mistakes filled in.
     *
     * @param boards the board before each move
     */
    static List<Analyzed> judge(List<Analyzed> moves, List<PlayerBoard> boards) {
        MoveJudge judge = new MoveJudge();
        List<Analyzed> judged = new ArrayList<>(moves.size());
        for (int i = 0; i < moves.size(); i++) judged.add(judge.next(moves.get(i), boards.get(i)));
        return judged;
    }

    private Analyzed next(Analyzed move, PlayerBoard board) {
        Placement p = move.placement();
        if (p.isErase()) return move;
        Analyzed judged = move.correct() ? move.with(check(move, board), null) : move.with(move.check(), mistake(board, p));
        last.put(p.cell(), judged);
        return judged;
    }

    /** What the notes back up of a correct digit. The eliminations they don't show yet wait in {@link #pending}. */
    private NotesCheck check(Analyzed move, PlayerBoard board) {
        List<StrategyEnum> credited = new ArrayList<>();
        List<Uncredited> still = new ArrayList<>();
        for (Uncredited e : pending) {
            if (shown(board, e.removed()) == Shown.YES) credited.add(e.strategy());
            else still.add(e);
        }
        // Whether the digit's hardest is one of its own eliminations their notes don't show, or contradict.
        boolean uncredited = false, contradicted = false;
        // After a hint, the eliminations are the hint's.
        int own = move.hintSteps() == 0 ? move.found().size() : 0;
        for (int k = 0; k < own; k++) {
            Uncredited e = new Uncredited(move.found().get(k), move.removed().get(k));
            Shown shown = shown(board, e.removed());
            if (shown == Shown.YES) {
                credited.add(e.strategy());
                continue;
            }
            still.add(e);
            if (e.strategy() != move.technique()) continue;
            uncredited = true;
            if (shown == Shown.NO) contradicted = true;
        }
        pending = still;
        Analyzed before = last.get(move.placement().cell());
        boolean guessed = uncredited && before != null && before.mistake() != null && before.mistake().why() == Why.GUESS;
        return new NotesCheck(credited, contradicted ? move.technique() : null, guessed ? before.placement().digit() : 0);
    }

    private static Mistake mistake(PlayerBoard board, Placement p) {
        WrittenDigits written = board.written();
        Unit clash = written.clash(board.rules(), p.cell(), p.digit());
        if (clash != null) return new Mistake(Why.SLIP, clash, false);
        if (!written.allows(board.rules(), p.cell(), p.digit())) return new Mistake(Why.UNKNOWN, null, false);
        // Notes under a digit already in the cell are out of sight.
        int noted = board.notes() == null || written.sure()[p.cell()] != PidokuRules.EMPTY ? 0 : board.notes()[p.cell()];
        return new Mistake(Why.GUESS, null, noted != 0 && (noted & (1 << p.digit())) == 0);
    }

    /**
     * Whether the player's notes show an elimination: in each cell it clears that they had notes in,
     * the digit is left out though the digits on the board still allow it. No notes (null, or none in
     * those cells) is no telling, never a no.
     */
    static Shown shown(PlayerBoard board, List<Candidate> removed) {
        int[] notes = board.notes();
        if (notes == null) return Shown.UNKNOWN;
        int seen = 0;
        for (Candidate c : removed) {
            int cell = c.position().index(board.rules().getSize());
            if (board.written().sure()[cell] != PidokuRules.EMPTY || notes[cell] == 0) continue;
            // Ruled out by a digit since: the notes would leave it out anyway.
            if (!board.written().allows(board.rules(), cell, c.value())) continue;
            if ((notes[cell] & (1 << c.value())) != 0) return Shown.NO;
            seen++;
        }
        return seen > 0 ? Shown.YES : Shown.UNKNOWN;
    }
}
