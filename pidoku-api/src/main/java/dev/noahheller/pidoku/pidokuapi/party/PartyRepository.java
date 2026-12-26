package dev.noahheller.pidoku.pidokuapi.party;

import dev.noahheller.pidoku.pidokuapi.common.ShareCodeGenerator;
import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.player.ProfileVisibility;
import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Parties, their puzzles and their members (V24), and the attempts of their races. A co-op party's
 * boards are in {@link CoopRepository}. The rules are {@link PartyService}'s: this only reads and
 * writes, in its caller's transaction.
 */
@Repository
class PartyRepository {

    private final JdbcClient jdbc;

    PartyRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // --- Parties ---------------------------------------------------------------------------------

    /** @param code as a player typed or pasted it */
    Optional<Party> find(String code) {
        return jdbc.sql("SELECT * FROM parties WHERE code = :code")
                .param("code", ShareCodeGenerator.normalize(code))
                .query(PartyRepository::toParty)
                .optional();
    }

    Optional<Party> findById(long partyId) {
        return jdbc.sql("SELECT * FROM parties WHERE id = :id")
                .param("id", partyId)
                .query(PartyRepository::toParty)
                .optional();
    }

    /** {@link #find}, row-locked until the transaction ends, so changes to a party happen one at a time. */
    Optional<Party> lock(String code) {
        return jdbc.sql("SELECT * FROM parties WHERE code = :code FOR UPDATE")
                .param("code", ShareCodeGenerator.normalize(code))
                .query(PartyRepository::toParty)
                .optional();
    }

    /** A new lobby, without puzzles or members yet. */
    Party insert(String code, PartyMode mode, long hostId, boolean sharedNotes, Instant now) {
        return jdbc.sql("""
                        INSERT INTO parties (code, mode, host_id, created_at, shared_notes)
                        VALUES (:code, :mode, :host, :now, :sharedNotes) RETURNING *
                        """)
                .param("code", code)
                .param("mode", mode.name())
                .param("host", hostId)
                .param("now", SqlTimes.utc(now))
                .param("sharedNotes", sharedNotes)
                .query(PartyRepository::toParty)
                .single();
    }

    /** When the host started each party they started after {@code since}, oldest first. */
    List<Instant> startedAfter(long hostId, Instant since) {
        return jdbc.sql("""
                        SELECT started_at FROM parties
                        WHERE host_id = :host AND started_at > :since ORDER BY started_at
                        """)
                .param("host", hostId)
                .param("since", SqlTimes.utc(since))
                .query(SqlTimes::onlyInstant)
                .list();
    }

    void cancelLobbiesOf(long hostId) {
        jdbc.sql("UPDATE parties SET status = 'CANCELLED' WHERE host_id = :host AND status = 'LOBBY'")
                .param("host", hostId)
                .update();
    }

    void updateSettings(long partyId, PartyMode mode, boolean sharedNotes) {
        jdbc.sql("UPDATE parties SET mode = :mode, shared_notes = :sharedNotes WHERE id = :id")
                .param("mode", mode.name())
                .param("sharedNotes", sharedNotes)
                .param("id", partyId)
                .update();
    }

    void setRematch(long partyId, long rematchId) {
        jdbc.sql("UPDATE parties SET rematch_id = :rematch WHERE id = :id")
                .param("rematch", rematchId)
                .param("id", partyId)
                .update();
    }

    /**
     * @param now      when the host pressed Start, which counts toward their limit
     * @param startsAt when the boards are shown
     */
    void start(long partyId, Instant now, Instant startsAt) {
        jdbc.sql("""
                        UPDATE parties SET status = 'RUNNING', started_at = :now, starts_at = :startsAt
                        WHERE id = :id
                        """)
                .param("now", SqlTimes.utc(now))
                .param("startsAt", SqlTimes.utc(startsAt))
                .param("id", partyId)
                .update();
    }

    /** @return false if the party wasn't in {@code from} any more, which changes nothing */
    boolean setStatus(long partyId, PartyStatus from, PartyStatus to, Instant finishedAt) {
        return jdbc.sql("UPDATE parties SET status = :to, finished_at = :finishedAt WHERE id = :id AND status = :from")
                .param("to", to.name())
                .param("from", from.name())
                .param("finishedAt", SqlTimes.utc(finishedAt))
                .param("id", partyId)
                .update() > 0;
    }

    private static Party toParty(ResultSet rs, int row) throws SQLException {
        return new Party(rs.getLong("id"), rs.getString("code"), PartyMode.valueOf(rs.getString("mode")),
                rs.getObject("host_id", Long.class), PartyStatus.valueOf(rs.getString("status")),
                SqlTimes.instant(rs, "created_at"), SqlTimes.instant(rs, "starts_at"), SqlTimes.instant(rs, "finished_at"),
                rs.getObject("rematch_id", Long.class), rs.getBoolean("shared_notes"));
    }

    // --- Puzzles ---------------------------------------------------------------------------------

    /**
     * One of a party's puzzles.
     *
     * @param position 1 for the first
     * @param puzzleId null until the party starts
     */
    record PartyPuzzleRow(int position, Difficulty difficulty, Long puzzleId, String shareCode, int emptyCells) {
    }

    /** In order. */
    List<PartyPuzzleRow> puzzles(long partyId) {
        return jdbc.sql("""
                        SELECT pp.position, pp.difficulty, pp.puzzle_id, p.share_code,
                               COALESCE(p.size * p.size - p.clue_count, 0) AS empty_cells
                        FROM party_puzzles pp
                        LEFT JOIN puzzles p ON p.id = pp.puzzle_id
                        WHERE pp.party_id = :party
                        ORDER BY pp.position
                        """)
                .param("party", partyId)
                .query((rs, i) -> new PartyPuzzleRow(rs.getInt("position"), Difficulty.valueOf(rs.getString("difficulty")),
                        rs.getObject("puzzle_id", Long.class), rs.getString("share_code"), rs.getInt("empty_cells")))
                .list();
    }

    /** Gives the party these puzzles in place of any it had, by difficulty: which ones is settled when it starts. */
    void replacePuzzles(long partyId, List<Difficulty> difficulties) {
        jdbc.sql("DELETE FROM party_puzzles WHERE party_id = :party").param("party", partyId).update();
        for (int i = 0; i < difficulties.size(); i++) {
            jdbc.sql("INSERT INTO party_puzzles (party_id, position, difficulty) VALUES (:party, :position, :difficulty)")
                    .param("party", partyId)
                    .param("position", i + 1)
                    .param("difficulty", difficulties.get(i).name())
                    .update();
        }
    }

    void setPuzzle(long partyId, int position, long puzzleId) {
        jdbc.sql("UPDATE party_puzzles SET puzzle_id = :puzzle WHERE party_id = :party AND position = :position")
                .param("puzzle", puzzleId)
                .param("party", partyId)
                .param("position", position)
                .update();
    }

    // --- Members ---------------------------------------------------------------------------------

    /**
     * A member, with what the viewer needs to know about them.
     *
     * @param friend           they're the viewer's friend
     * @param leftAt           when they gave up partway; null while they're in it
     * @param progressPosition the puzzle they were on at their game's last report (race)
     * @param progressFilled   how many of its empty cells they had filled correctly
     */
    record MemberRow(long playerId, String displayName, ProfileVisibility profileVisibility, boolean friend,
                     Instant leftAt, Integer progressPosition, Integer progressFilled, Instant progressAt) {

        boolean left() {
            return leftAt != null;
        }
    }

    /** By when they joined. */
    List<MemberRow> members(long partyId, long viewerId) {
        return jdbc.sql("""
                        SELECT m.player_id, p.display_name, p.profile_visibility,
                               m.player_id IN (SELECT friend_id FROM friendships WHERE player_id = :viewer) AS friend,
                               m.left_at, m.progress_position, m.progress_filled, m.progress_at
                        FROM party_members m
                        JOIN players p ON p.id = m.player_id
                        WHERE m.party_id = :party
                        ORDER BY m.joined_at, m.player_id
                        """)
                .param("party", partyId)
                .param("viewer", viewerId)
                .query((rs, i) -> new MemberRow(rs.getLong("player_id"), rs.getString("display_name"),
                        ProfileVisibility.fromId(rs.getString("profile_visibility")), rs.getBoolean("friend"),
                        SqlTimes.instant(rs, "left_at"), rs.getObject("progress_position", Integer.class),
                        rs.getObject("progress_filled", Integer.class), SqlTimes.instant(rs, "progress_at")))
                .list();
    }

    /** The player's own membership, also after they left partway. */
    Optional<MemberRow> member(long partyId, long playerId) {
        return members(partyId, playerId).stream().filter(m -> m.playerId() == playerId).findFirst();
    }

    /** Whether the player is in the party and hasn't left. */
    boolean isPlaying(long partyId, long playerId) {
        return member(partyId, playerId).filter(m -> !m.left()).isPresent();
    }

    List<Long> memberIds(long partyId) {
        return jdbc.sql("SELECT player_id FROM party_members WHERE party_id = :party")
                .param("party", partyId)
                .query(Long.class)
                .list();
    }

    /** How many members haven't left. */
    int countPlaying(long partyId) {
        return jdbc.sql("SELECT count(*) FROM party_members WHERE party_id = :party AND left_at IS NULL")
                .param("party", partyId)
                .query(Integer.class)
                .single();
    }

    void addMember(long partyId, long playerId, Instant now) {
        jdbc.sql("INSERT INTO party_members (party_id, player_id, joined_at) VALUES (:party, :player, :now)")
                .param("party", partyId)
                .param("player", playerId)
                .param("now", SqlTimes.utc(now))
                .update();
    }

    void removeMember(long partyId, long playerId) {
        jdbc.sql("DELETE FROM party_members WHERE party_id = :party AND player_id = :player")
                .param("party", partyId)
                .param("player", playerId)
                .update();
    }

    /** They gave up partway: still listed, as having left. */
    void markLeft(long partyId, long playerId, Instant now) {
        jdbc.sql("UPDATE party_members SET left_at = :now WHERE party_id = :party AND player_id = :player")
                .param("now", SqlTimes.utc(now))
                .param("party", partyId)
                .param("player", playerId)
                .update();
    }

    /** A racer's report of how far they are. Ignored from someone who isn't playing. */
    void saveProgress(long partyId, long playerId, int position, int filled, Instant now) {
        jdbc.sql("""
                        UPDATE party_members SET progress_position = :position, progress_filled = :filled, progress_at = :now
                        WHERE party_id = :party AND player_id = :player AND left_at IS NULL
                        """)
                .param("position", position)
                .param("filled", filled)
                .param("now", SqlTimes.utc(now))
                .param("party", partyId)
                .param("player", playerId)
                .update();
    }

    // --- Race attempts ---------------------------------------------------------------------------

    /** A member's attempt at one of a race's puzzles. {@code completedAt} is null until it's solved. */
    record RaceAttemptRow(long playerId, int position, Instant completedAt, long elapsedMs, long penaltyMs,
                          int mistakes, int hintsUsed) {
    }

    /** Every member's, each one's in the puzzles' order. */
    List<RaceAttemptRow> raceAttempts(long partyId) {
        return jdbc.sql("""
                        SELECT a.player_id, pp.position, a.completed_at, COALESCE(a.elapsed_ms, 0) AS elapsed_ms,
                               a.penalty_ms, a.mistakes, a.hints_used
                        FROM attempts a
                        JOIN party_puzzles pp ON pp.party_id = a.party_id AND pp.puzzle_id = a.puzzle_id
                        WHERE a.party_id = :party
                        ORDER BY pp.position
                        """)
                .param("party", partyId)
                .query((rs, i) -> new RaceAttemptRow(rs.getLong("player_id"), rs.getInt("position"),
                        SqlTimes.instant(rs, "completed_at"), rs.getLong("elapsed_ms"), rs.getLong("penalty_ms"),
                        rs.getInt("mistakes"), rs.getInt("hints_used")))
                .list();
    }

    /** The last solve of a race, once everyone still in it has solved every puzzle. */
    Optional<Instant> raceFinishedAt(long partyId) {
        return jdbc.sql("""
                        SELECT CASE WHEN bool_and(done.count = (SELECT count(*) FROM party_puzzles WHERE party_id = :party))
                                    THEN max(done.last) END
                        FROM party_members m
                        LEFT JOIN LATERAL (SELECT count(*) AS count, max(a.completed_at) AS last FROM attempts a
                                           WHERE a.party_id = m.party_id AND a.player_id = m.player_id
                                             AND a.completed_at IS NOT NULL) done ON true
                        WHERE m.party_id = :party AND m.left_at IS NULL
                        """)
                .param("party", partyId)
                .query(SqlTimes::onlyInstant)
                .optional();
    }

    /** Everyone's. */
    void deleteUnfinishedAttempts(long partyId) {
        jdbc.sql("DELETE FROM attempts WHERE party_id = :party AND completed_at IS NULL")
                .param("party", partyId)
                .update();
    }

    /** One member's. */
    void deleteUnfinishedAttempts(long partyId, long playerId) {
        jdbc.sql("DELETE FROM attempts WHERE party_id = :party AND player_id = :player AND completed_at IS NULL")
                .param("party", partyId)
                .param("player", playerId)
                .update();
    }
}
