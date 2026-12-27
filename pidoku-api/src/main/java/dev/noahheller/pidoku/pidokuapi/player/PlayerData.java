package dev.noahheller.pidoku.pidokuapi.player;

import org.springframework.core.annotation.Order;

/**
 * What one feature keeps about players, so that it moves or goes with them. Every feature with a
 * table that points at {@code players} implements this for its own tables, and {@link PlayerService}
 * calls them all in one transaction, with the players locked. They run in no set order, except where
 * one has an {@link Order} and says why.
 *
 * <p>PlayerMergeTest and PlayerDeletionTest fail on a table that none of them looks after.
 */
public interface PlayerData {

    /**
     * Moves what's kept about one player to another. {@code from} is deleted afterward, so nothing
     * may point at them any more; where both have something only one can, {@code to} keeps theirs.
     */
    void merge(long from, long to);

    /** Deletes what's kept about the player, who is deleted afterward, so nothing may point at them any more. */
    void delete(long playerId);
}
