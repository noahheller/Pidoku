package dev.noahheller.pidoku.pidokuapi.support;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Base class for tests that boot the whole application against a real Postgres, so Flyway
 * migrations and Hibernate's schema validation run exactly as in production. Every test starts
 * with empty tables.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
public abstract class IntegrationTest {

    @Autowired
    protected JdbcTemplate jdbc;

    @BeforeEach
    void emptyTables() {
        String tables = jdbc.queryForObject("""
                SELECT string_agg(quote_ident(tablename), ', ') FROM pg_tables
                WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history'
                """, String.class);
        jdbc.execute("TRUNCATE " + tables + " RESTART IDENTITY CASCADE");
    }

    /**
     * Makes two players friends straight in the database, creating them if needed: for tests that
     * need a friendship but aren't about how one is made (see FriendRequestControllerTest).
     */
    protected void befriend(String uidA, String uidB) {
        for (String uid : new String[]{uidA, uidB}) {
            jdbc.update("INSERT INTO players (firebase_uid) VALUES (?) ON CONFLICT (firebase_uid) DO NOTHING", uid);
        }
        jdbc.update("""
                INSERT INTO friendships (player_id, friend_id)
                SELECT x.id, y.id FROM players x, players y
                WHERE (x.firebase_uid, y.firebase_uid) IN ((?, ?), (?, ?))
                ON CONFLICT DO NOTHING
                """, uidA, uidB, uidB, uidA);
    }
}
