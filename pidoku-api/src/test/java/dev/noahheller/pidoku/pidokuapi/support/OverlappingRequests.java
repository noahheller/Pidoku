package dev.noahheller.pidoku.pidokuapi.support;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Makes two requests overlap in the worst way, the same way every time: the second arrives once the
 * first has made its change but not committed it, so it reads the old state and then has to wait.
 */
public final class OverlappingRequests {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public OverlappingRequests(JdbcTemplate jdbc, PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    /**
     * Runs {@code first} in a transaction (MockMvc requests made on the calling thread join it),
     * then {@code second} on another thread, and commits the first once the second is waiting for a
     * row the first has locked.
     *
     * @return what {@code second} returned
     * @throws IllegalStateException if the second never had to wait, so the two didn't overlap
     */
    public <T> T run(Runnable first, Callable<T> second) throws Exception {
        try (ExecutorService executor = Executors.newSingleThreadExecutor()) {
            Future<T> waiting = transaction.execute(status -> {
                first.run();
                Future<T> started = executor.submit(second);
                awaitBlocked(started);
                return started;
            });
            return waiting.get(TIMEOUT.toSeconds(), TimeUnit.SECONDS);
        }
    }

    private void awaitBlocked(Future<?> request) {
        long deadline = System.nanoTime() + TIMEOUT.toNanos();
        while (System.nanoTime() < deadline && !request.isDone()) {
            // pg_locks is read afresh each time, unlike pg_stat_activity, which keeps one answer per transaction.
            if (jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted)", Boolean.class)) {
                return;
            }
            try {
                Thread.sleep(10);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }
        throw new IllegalStateException("The second request didn't wait for the first");
    }
}
