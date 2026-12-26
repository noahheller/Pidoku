package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.party.PartyResponses.CoopBoard;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Co-op parties' shared boards and the digits placed on them (V25). The rules are
 * {@link CoopService}'s: this only reads and writes, in its caller's transaction.
 */
@Repository
class CoopRepository {

    private final JdbcClient jdbc;

    CoopRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * A shared board.
     *
     * @param board       its digits so far, as {@link Grids} encodes them
     * @param completedAt when its last cell was filled; null until then
     * @param notes       the team's notes as stored (see {@link CoopNotes}); null until first changed
     */
    record CoopBoardRow(int position, String board, int version, Instant completedAt, String notes, int notesVersion) {

        /** As players see it: with the team's notes when the party shares them. */
        CoopBoard response(boolean sharedNotes) {
            int[] values = Grids.toCells(board);
            return new CoopBoard(position, values, version, completedAt,
                    sharedNotes ? CoopNotes.parse(notes, values.length) : null, notesVersion);
        }
    }

    /** What a member has done on a party's boards: correct digits placed, and wrong ones. */
    record CoopMovesRow(long playerId, int placed, int mistakes) {
    }

    /** The party's boards in order. */
    List<CoopBoardRow> boards(long partyId) {
        return jdbc.sql("SELECT * FROM coop_boards WHERE party_id = :party ORDER BY position")
                .param("party", partyId)
                .query(CoopRepository::toBoard)
                .list();
    }

    CoopBoardRow board(long partyId, int position) {
        return jdbc.sql("SELECT * FROM coop_boards WHERE party_id = :party AND position = :position")
                .param("party", partyId)
                .param("position", position)
                .query(CoopRepository::toBoard)
                .single();
    }

    /** The board, row-locked: one change at a time per board, each seeing it as the one before left it. */
    CoopBoardRow lockBoard(long partyId, int position) {
        return jdbc.sql("SELECT * FROM coop_boards WHERE party_id = :party AND position = :position FOR UPDATE")
                .param("party", partyId)
                .param("position", position)
                .query(CoopRepository::toBoard)
                .single();
    }

    void insertBoard(long partyId, int position, String givens) {
        jdbc.sql("INSERT INTO coop_boards (party_id, position, board) VALUES (:party, :position, :board)")
                .param("party", partyId)
                .param("position", position)
                .param("board", givens)
                .update();
    }

    /** Writes the whole board, so only while holding {@link #lockBoard}. */
    void updateBoard(long partyId, CoopBoardRow board) {
        jdbc.sql("""
                        UPDATE coop_boards SET board = :board, version = :version, completed_at = :completedAt,
                                               notes = :notes, notes_version = :notesVersion
                        WHERE party_id = :party AND position = :position
                        """)
                .param("board", board.board())
                .param("version", board.version())
                .param("completedAt", SqlTimes.utc(board.completedAt()))
                .param("notes", board.notes())
                .param("notesVersion", board.notesVersion())
                .param("party", partyId)
                .param("position", board.position())
                .update();
    }

    /** When the last board was filled, once they all are. */
    Optional<Instant> finishedAt(long partyId) {
        return jdbc.sql("""
                        SELECT CASE WHEN bool_and(completed_at IS NOT NULL) THEN max(completed_at) END
                        FROM coop_boards WHERE party_id = :party
                        """)
                .param("party", partyId)
                .query(SqlTimes::onlyInstant)
                .optional();
    }

    void insertMove(long partyId, int position, long playerId, int cell, int digit, boolean correct, Instant now) {
        jdbc.sql("""
                        INSERT INTO coop_moves (party_id, position, player_id, cell, digit, correct, created_at)
                        VALUES (:party, :position, :player, :cell, :digit, :correct, :now)
                        """)
                .param("party", partyId)
                .param("position", position)
                .param("player", playerId)
                .param("cell", cell)
                .param("digit", digit)
                .param("correct", correct)
                .param("now", SqlTimes.utc(now))
                .update();
    }

    /** Of the members who have placed any digit, right or wrong. */
    List<CoopMovesRow> moves(long partyId) {
        return jdbc.sql("""
                        SELECT player_id, count(*) FILTER (WHERE correct) AS placed, count(*) FILTER (WHERE NOT correct) AS mistakes
                        FROM coop_moves WHERE party_id = :party GROUP BY player_id
                        """)
                .param("party", partyId)
                .query((rs, i) -> new CoopMovesRow(rs.getLong("player_id"), rs.getInt("placed"), rs.getInt("mistakes")))
                .list();
    }

    int countMistakes(long partyId, long playerId) {
        return jdbc.sql("SELECT count(*) FROM coop_moves WHERE party_id = :party AND player_id = :player AND NOT correct")
                .param("party", partyId)
                .param("player", playerId)
                .query(Integer.class)
                .single();
    }

    private static CoopBoardRow toBoard(ResultSet rs, int row) throws SQLException {
        return new CoopBoardRow(rs.getInt("position"), rs.getString("board"), rs.getInt("version"),
                SqlTimes.instant(rs, "completed_at"), rs.getString("notes"), rs.getInt("notes_version"));
    }
}
