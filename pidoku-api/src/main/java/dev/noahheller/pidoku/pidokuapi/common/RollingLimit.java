package dev.noahheller.pidoku.pidokuapi.common;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * A free allowance over a rolling window, such as 3 drills in any 24 hours: each use counts until
 * the window has passed since it, rather than all of them starting over at midnight.
 */
public record RollingLimit(int uses, Duration window) {

    /** Uses up to this moment no longer count. */
    public Instant since(Instant now) {
        return now.minus(window);
    }

    /** @param used when each use that still counts was (after {@link #since}), oldest first */
    public Remaining remaining(List<Instant> used) {
        int left = Math.max(0, uses - used.size());
        // Another frees up once enough of the oldest have left the window to bring the count under the limit.
        Instant nextAt = left > 0 ? null : used.get(used.size() - uses).plus(window);
        return new Remaining(left, nextAt);
    }

    /**
     * What's left of the allowance.
     *
     * @param left   how many uses; null for no limit
     * @param nextAt when another frees up; null unless there are none left
     */
    public record Remaining(Integer left, Instant nextAt) {

        public static final Remaining UNLIMITED = new Remaining(null, null);

        public boolean none() {
            return left != null && left == 0;
        }
    }
}
