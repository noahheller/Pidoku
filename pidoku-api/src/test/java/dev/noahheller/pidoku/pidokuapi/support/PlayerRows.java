package dev.noahheller.pidoku.pidokuapi.support;

import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Set;
import java.util.TreeSet;

/**
 * A player with a row in every table that points at players, to check that merging or deleting a
 * player misses none of them. Which those are comes from Postgres's catalog, so a new table fails
 * those tests until it has a row here and a {@code PlayerData} that looks after it.
 */
public final class PlayerRows {

    private final JdbcTemplate jdbc;

    public PlayerRows(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Every column that references {@code players}, as {@code table.column}. */
    public Set<String> columns() {
        return new TreeSet<>(jdbc.queryForList("""
                SELECT c.conrelid::regclass || '.' || a.attname
                FROM pg_constraint c
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
                WHERE c.contype = 'f' AND c.confrelid = 'players'::regclass
                """, String.class));
    }

    /** Those of {@link #columns} that have the player in some row. */
    public Set<String> columnsWith(long playerId) {
        Set<String> found = new TreeSet<>();
        for (String column : columns()) {
            String table = column.substring(0, column.indexOf('.'));
            if (jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + table + " WHERE " + column + " = ?)", Boolean.class, playerId)) {
                found.add(column);
            }
        }
        return found;
    }

    /** Gives the player a row in each table, with two made-up players as their friends and party guests. */
    public void addTo(long player, Puzzle puzzle) {
        long friend = addPlayer("friend-of-" + player);
        long stranger = addPlayer("stranger-to-" + player);

        long attempt = insert("""
                INSERT INTO attempts (player_id, puzzle_id, started_at, completed_at, elapsed_ms)
                VALUES (?, ?, now() - interval '2 minutes', now(), 120000) RETURNING id
                """, player, puzzle.getId());
        jdbc.update("INSERT INTO attempt_placements (attempt_id, placements, hints, created_at) VALUES (?, '[]', '[]', now())", attempt);
        jdbc.update("INSERT INTO events (player_id, type) VALUES (?, 'share')", player);

        long drill = insert("""
                INSERT INTO drills (puzzle_id, step, strategy, board, notes, empty_cells, engine_version)
                VALUES (?, 0, 'NAKED_PAIR', ?, '0', 50, 'test') RETURNING id
                """, puzzle.getId(), TestPuzzles.GIVENS);
        jdbc.update("INSERT INTO drill_attempts (player_id, drill_id, strategy, started_at) VALUES (?, ?, 'NAKED_PAIR', now())",
                player, drill);
        jdbc.update("INSERT INTO lesson_completions (player_id, strategy, completed_at) VALUES (?, 'NAKED_PAIR', now())", player);

        jdbc.update("INSERT INTO supporter_codes (player_id, code, expires_at) VALUES (?, 'PI-7K3M9QAB', now() + interval '1 day')", player);
        jdbc.update("INSERT INTO kofi_payments (transaction_id, player_id) VALUES ('tx-1', ?)", player);

        jdbc.update("INSERT INTO friendships (player_id, friend_id) VALUES (?, ?), (?, ?)", player, friend, friend, player);
        jdbc.update("INSERT INTO friend_requests (sender_id, recipient_id) VALUES (?, ?), (?, ?)", player, stranger, stranger, player);
        jdbc.update("INSERT INTO friend_request_sends (sender_id) VALUES (?)", player);

        long party = insert("""
                INSERT INTO parties (code, mode, host_id, status, started_at, starts_at)
                VALUES ('PARTY234', 'COOP', ?, 'RUNNING', now(), now()) RETURNING id
                """, player);
        jdbc.update("INSERT INTO party_members (party_id, player_id) VALUES (?, ?), (?, ?)", party, player, party, friend);
        jdbc.update("INSERT INTO party_puzzles (party_id, position, difficulty, puzzle_id) VALUES (?, 1, ?, ?)",
                party, puzzle.getDifficulty().name(), puzzle.getId());
        jdbc.update("INSERT INTO coop_boards (party_id, position, board) VALUES (?, 1, ?)", party, TestPuzzles.GIVENS);
        jdbc.update("INSERT INTO coop_moves (party_id, position, player_id, cell, digit, correct) VALUES (?, 1, ?, 0, 1, true)",
                party, player);
    }

    private long addPlayer(String uid) {
        return insert("INSERT INTO players (firebase_uid) VALUES (?) RETURNING id", uid);
    }

    private long insert(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }
}
