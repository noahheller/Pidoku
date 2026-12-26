package dev.noahheller.pidoku.pidokuapi.puzzle;

import dev.noahheller.pidokuengine.strategy.Move;

import java.util.Collection;
import java.util.Comparator;
import java.util.List;

/**
 * A digit in a cell's notes, as the frontend sends and receives it.
 *
 * @param cell the cell's row-major index
 */
public record CandidateRef(int cell, int digit) {

    /** @param size the board's size */
    public static CandidateRef of(Move.Candidate candidate, int size) {
        return new CandidateRef(candidate.position().index(size), candidate.value());
    }

    /** The candidates in reading order: by cell, then by digit. */
    public static List<CandidateRef> inOrder(Collection<Move.Candidate> candidates, int size) {
        return candidates.stream()
                .map(candidate -> of(candidate, size))
                .sorted(Comparator.comparingInt(CandidateRef::cell).thenComparingInt(CandidateRef::digit))
                .toList();
    }
}
