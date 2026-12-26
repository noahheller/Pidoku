package dev.noahheller.pidoku.pidokuapi.attempt;

import dev.noahheller.pidoku.pidokuapi.player.Player;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface AttemptRepository extends JpaRepository<Attempt, Long> {

    /**
     * Starts an attempt unless the player already has an unfinished one at this puzzle (the
     * partial unique index attempts_open_key). Safe when two requests arrive together: the second
     * waits for the first and then inserts nothing.
     */
    @Modifying
    @Query(value = """
            INSERT INTO attempts (player_id, puzzle_id, started_at)
            VALUES (:playerId, :puzzleId, :startedAt)
            ON CONFLICT (player_id, puzzle_id) WHERE completed_at IS NULL DO NOTHING
            """, nativeQuery = true)
    void insertIfNoneOpen(@Param("playerId") long playerId, @Param("puzzleId") long puzzleId,
                          @Param("startedAt") Instant startedAt);

    /**
     * Starts the player's attempt at a party race's puzzle, timed from {@code startedAt}. An
     * unfinished attempt they already had at the puzzle outside the party (it can't have been
     * picked for them, but a share link could have reached them since) is taken over and started
     * afresh; one already in this party is left as it is, so asking again changes nothing.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            INSERT INTO attempts (player_id, puzzle_id, started_at, party_id)
            VALUES (:playerId, :puzzleId, :startedAt, :partyId)
            ON CONFLICT (player_id, puzzle_id) WHERE completed_at IS NULL DO UPDATE
                SET party_id = EXCLUDED.party_id, started_at = EXCLUDED.started_at, hints_used = 0,
                    hint_penalty_ms = 0, last_hint = NULL, progress = NULL, progress_updated_at = NULL,
                    auto_notes_used = false
                WHERE attempts.party_id IS NULL
            """, nativeQuery = true)
    void insertForParty(@Param("playerId") long playerId, @Param("puzzleId") long puzzleId,
                        @Param("startedAt") Instant startedAt, @Param("partyId") long partyId);

    /** The player's attempt at a puzzle in a party race, if it's started. */
    @Query("SELECT a FROM Attempt a WHERE a.player = :player AND a.puzzle.id = :puzzleId AND a.partyId = :partyId")
    Optional<Attempt> findInParty(@Param("player") Player player, @Param("puzzleId") long puzzleId,
                                  @Param("partyId") long partyId);

    /** The player's unfinished attempt at a puzzle, if there is one. */
    @Query("SELECT a FROM Attempt a WHERE a.player = :player AND a.puzzle.id = :puzzleId AND a.completedAt IS NULL")
    Optional<Attempt> findOpen(@Param("player") Player player, @Param("puzzleId") long puzzleId);

    /**
     * {@link #findOpen}, row-locked for the rest of the transaction, to change it: read without the
     * lock, a completion arriving at the same time would be overwritten by the older copy. If one is
     * being recorded this waits for it, and then finds no unfinished attempt.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Attempt a WHERE a.player = :player AND a.puzzle.id = :puzzleId AND a.completedAt IS NULL")
    Optional<Attempt> findOpenForUpdate(@Param("player") Player player, @Param("puzzleId") long puzzleId);

    /** Whether the player has solved the puzzle (finished an attempt at it, at any time). */
    @Query("SELECT COUNT(a) > 0 FROM Attempt a WHERE a.player = :player AND a.puzzle.id = :puzzleId AND a.completedAt IS NOT NULL")
    boolean existsCompleted(@Param("player") Player player, @Param("puzzleId") long puzzleId);

    /**
     * One of the player's attempts with its puzzle, row-locked for the rest of the transaction so
     * two requests completing it at once don't both record a time.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Attempt a JOIN FETCH a.puzzle WHERE a.id = :id AND a.player = :player")
    Optional<Attempt> findForUpdate(@Param("id") long id, @Param("player") Player player);
}
