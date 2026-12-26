package dev.noahheller.pidoku.pidokuapi.practice;

import com.fasterxml.jackson.annotation.JsonInclude;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.attempt.HintResponse.UnitRef;
import dev.noahheller.pidoku.pidokuapi.web.ApiIds;
import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.explain.Explanation;
import dev.noahheller.pidokuengine.strategy.Move;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;

/** What the practice endpoints return. Cells are row-major indices, as everywhere in the API. */
public final class PracticeResponses {

    private PracticeResponses() {
    }

    /**
     * The player's practice page.
     *
     * @param techniques  every technique the engine has, cheapest first
     * @param freeDrills  drills a player without a supporter badge gets per 24 hours
     * @param drillsLeft  drills they can still start in the last 24 hours' window; null for a supporter
     * @param nextDrillAt when they can start another, if they've none left; null otherwise
     * @param supporter   the player has a supporter badge, so the combo lessons are open to them
     * @param combos      the combo lessons, cheapest technique first, listed for everyone
     */
    public record Practice(List<Technique> techniques, int freeDrills, Integer drillsLeft, Instant nextDrillAt,
                           boolean supporter, List<Combo> combos) {
    }

    /**
     * A combo lesson: the technique, then the single it leaves.
     *
     * @param strategy the technique, e.g. {@code X_WING}
     * @param tier     the technique's tier
     * @param done     the player finished it
     */
    public record Combo(String strategy, String tier, boolean done) {
    }

    /**
     * One technique's progress.
     *
     * @param strategy        the engine's name for it, e.g. {@code NAKED_PAIR}
     * @param lessonDone      the player finished its lesson
     * @param drillsAvailable there are drills of it to practice
     * @param drillsTried     drills of it the player finished (solved or gave up on)
     * @param drillsSolved    of those, the ones they got
     * @param firstTry        of those, the ones they got without a wrong answer or a hint
     */
    public record Technique(String strategy, boolean lessonDone, boolean drillsAvailable,
                            int drillsTried, int drillsSolved, int firstTry) {
    }

    /**
     * A drill to solve: find a move the technique makes on this board.
     *
     * @param attemptId  for answering
     * @param board      the digits, 0 for empty
     * @param notes      each cell's candidates as a bitmask (bit {@code 1 << digit}), 0 for a filled cell
     * @param wrongTries answers so far that weren't it
     * @param repeat     the player has seen every drill of the technique, so this is one again
     * @param drillsLeft as in {@link Practice}, counting this one; null for a supporter
     * @param area       where to look: the rows, columns and boxes of the solver's move, as in a
     *                   hint's first step. The app shades them for the techniques that work on
     *                   notes, so the player isn't hunting through a board full of them
     * @param hintsUsed  hints looked at so far (0 to {@link PracticeService#HINTS}), so a drill picked
     *                   up again shows them again
     */
    public record Drill(long attemptId, String strategy, int size, int[] board, int[] notes, int wrongTries,
                        boolean repeat, Integer drillsLeft, List<UnitRef> area, int hintsUsed) {
    }

    /**
     * A hint on a drill: the move it points toward, which the app reveals a level at a time.
     *
     * @param hintsUsed   the most hints looked at on this drill
     * @param explanation the move the solver would make
     */
    public record Hint(int hintsUsed, Step explanation) {
    }

    /**
     * What came of an answer, or of giving up.
     *
     * @param verdict     {@code CORRECT}, {@code NOT_THIS_TECHNIQUE} (true, but found some other
     *                    way), {@code WRONG}, or {@code REVEALED} for giving up
     * @param explanation the technique's move, once the drill is finished: the one the answer was
     *                    part of, or for giving up the one to learn from; null otherwise
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Result(String verdict, int wrongTries, Step explanation) {
    }

    /** A move as the engine explains it, in the shape of a hint's last step. */
    public record Step(String strategy, List<UnitRef> units, List<Integer> pattern, List<Integer> blockers,
                       Integer cell, Integer digit, List<CandidateRef> eliminations, String text) {

        public static Step from(Explanation explanation, int size) {
            return new Step(
                    explanation.strategy().name(),
                    units(explanation),
                    indices(explanation.pattern(), size),
                    indices(explanation.blockers(), size),
                    explanation.cell() == null ? null : index(explanation.cell(), size),
                    explanation.isPlacement() ? explanation.digit() : null,
                    explanation.eliminations().stream()
                            .sorted(Comparator.comparingInt((Move.Candidate c) -> index(c.position(), size))
                                    .thenComparingInt(Move.Candidate::value))
                            .map(c -> new CandidateRef(index(c.position(), size), c.value()))
                            .toList(),
                    explanation.text());
        }

        public static List<UnitRef> units(Explanation explanation) {
            return explanation.units().stream().map(u -> new UnitRef(ApiIds.of(u.type()), u.index())).toList();
        }
    }

    private static List<Integer> indices(List<BoardPosition> positions, int size) {
        return positions.stream().map(p -> index(p, size)).toList();
    }

    private static int index(BoardPosition position, int size) {
        return position.getRow() * size + position.getCol();
    }
}
