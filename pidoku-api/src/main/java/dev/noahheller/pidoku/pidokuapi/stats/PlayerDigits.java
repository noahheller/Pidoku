package dev.noahheller.pidoku.pidokuapi.stats;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;

import java.time.Instant;
import java.util.List;

/** A supporter's kept solves digit by digit, newest first, for the Lab's cards about digits. */
public record PlayerDigits(List<Solve> solves) {

    /**
     * @param notesKnown it's known when the player filled in notes across the board, and that time is
     *                   left out of the paces; without it a pace can be mostly notes
     * @param complete   every cell the player filled is in {@code moves}, from one unbroken log
     * @param moves      {@code [t, cell, digit, paceMs]} for each right digit the first time it went
     *                   in; {@code paceMs} is null when it isn't judged (the engine's SolvePace)
     */
    public record Solve(Difficulty difficulty, Instant completedAt, int size, boolean notesKnown, boolean complete,
                        List<List<Long>> moves) {
    }
}
