package dev.noahheller.pidoku.pidokuapi.puzzle;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.strategy.Move.Candidate;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CandidateRefTest {

    @Test
    void listsCandidatesByCellThenDigit() {
        List<Candidate> candidates = List.of(new Candidate(new BoardPosition(1, 0), 2),
                new Candidate(new BoardPosition(0, 8), 6), new Candidate(new BoardPosition(1, 0), 1));

        assertThat(CandidateRef.inOrder(candidates, 9))
                .containsExactly(new CandidateRef(8, 6), new CandidateRef(9, 1), new CandidateRef(9, 2));
    }
}
