package dev.noahheller.pidoku.pidokuapi.common;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/** Moments in time to and from SQL: a {@code timestamptz} column is an {@link OffsetDateTime} to the Postgres driver. */
public final class SqlTimes {

    private SqlTimes() {
    }

    /** {@code instant} as a query parameter; null stays null. */
    public static OffsetDateTime utc(Instant instant) {
        return instant == null ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    /** A {@code timestamptz} column's value, or null. */
    public static Instant instant(ResultSet rs, String column) throws SQLException {
        return toInstant(rs.getObject(column, OffsetDateTime.class));
    }

    /** A row's first column, for a query that selects only a {@code timestamptz}. A {@code RowMapper}. */
    public static Instant onlyInstant(ResultSet rs, int row) throws SQLException {
        return toInstant(rs.getObject(1, OffsetDateTime.class));
    }

    private static Instant toInstant(OffsetDateTime value) {
        return value == null ? null : value.toInstant();
    }
}
