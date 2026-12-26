package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.practice.DrillExtractor;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Cuts practice drills out of pool puzzles (the engine's {@link DrillExtractor}), for the
 * generator job. Only pool puzzles: a daily's board must not turn up as a drill before its day. A
 * solve gives dozens of hidden singles and maybe one triple, so at most {@value #PER_STRATEGY}
 * drills of a technique are kept from each puzzle, spread across its solve.
 *
 * <p>A puzzle is cut when it has no drills from the current engine: new pool puzzles, and after
 * an engine bump, every puzzle again. Re-cutting keeps the drills the new cut also makes, deletes
 * the rest, and retires (rather than deletes) those that players have tried, so their attempts
 * stay. Each puzzle is its own transaction and a run cuts at most {@value #PUZZLES_PER_RUN}, so
 * a job that runs out of time keeps what it did, and the rest waits for the next night.
 */
@Slf4j
@Component
public class DrillRefiller {

    static final int PER_STRATEGY = 3;
    static final int PUZZLES_PER_RUN = 500;

    private record Source(long id, int size, String givens) {
    }

    private record Stored(long id, int step, String strategy, String board, String notes) {
    }

    private final JdbcClient jdbc;
    private final TransactionTemplate transaction;
    private final Clock clock;

    public DrillRefiller(JdbcClient jdbc, PlatformTransactionManager transactionManager, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    /** @return how many drills were added */
    public int refill() {
        List<Source> sources = jdbc.sql("""
                        SELECT id, size, givens FROM puzzles p
                        WHERE source = 'POOL' AND NOT EXISTS (
                            SELECT 1 FROM drills d
                            WHERE d.puzzle_id = p.id AND d.engine_version = :version AND d.retired_at IS NULL)
                        ORDER BY id LIMIT :limit
                        """)
                .param("version", PidokuEngine.VERSION)
                .param("limit", PUZZLES_PER_RUN)
                .query((rs, n) -> new Source(rs.getLong("id"), rs.getInt("size"), rs.getString("givens")))
                .list();
        Map<StrategyEnum, Integer> added = new EnumMap<>(StrategyEnum.class);
        int failed = 0;
        for (Source source : sources) {
            Map<StrategyEnum, Integer> fromPuzzle = new EnumMap<>(StrategyEnum.class);
            try {
                transaction.executeWithoutResult(status -> cut(source, fromPuzzle));
                fromPuzzle.forEach((strategy, n) -> added.merge(strategy, n, Integer::sum));
            } catch (RuntimeException e) {
                // One puzzle must not cost the others theirs; it's tried again next run.
                failed++;
                log.warn("Couldn't cut drills from puzzle {}", source.id(), e);
            }
        }
        int total = added.values().stream().mapToInt(Integer::intValue).sum();
        log.info("Added {} drills from {} pool puzzles ({} failed){}: {}", total, sources.size(), failed,
                sources.size() == PUZZLES_PER_RUN ? ", the most per run, more next time" : "", added);
        return total;
    }

    /** Cuts the puzzle with the current engine, replacing drills an older one cut that it doesn't. */
    private void cut(Source source, Map<StrategyEnum, Integer> added) {
        PidokuRules rules = new PidokuRules(source.size());
        int[][] givens = Grids.toGrid(Grids.toCells(source.givens()), source.size());
        Map<Integer, Drill> fresh = new HashMap<>();
        for (Drill drill : sample(DrillExtractor.extract(rules, givens))) {
            fresh.put(drill.step(), drill);
        }

        List<Stored> stored = jdbc.sql("""
                        SELECT id, step, strategy, board, notes FROM drills
                        WHERE puzzle_id = :puzzleId AND retired_at IS NULL
                        """)
                .param("puzzleId", source.id())
                .query((rs, n) -> new Stored(rs.getLong("id"), rs.getInt("step"), rs.getString("strategy"),
                        rs.getString("board"), rs.getString("notes")))
                .list();
        for (Stored old : stored) {
            Drill same = fresh.get(old.step());
            if (same != null && same.strategy().name().equals(old.strategy())
                    && Grids.encode(same.board()).equals(old.board())
                    && NoteMasks.encode(same.notes()).equals(old.notes())) {
                jdbc.sql("UPDATE drills SET engine_version = :version WHERE id = :id")
                        .param("version", PidokuEngine.VERSION).param("id", old.id()).update();
                fresh.remove(old.step());
            } else {
                retire(old.id());
            }
        }
        for (Drill drill : fresh.values()) {
            if (insert(source.id(), drill)) {
                added.merge(drill.strategy(), 1, Integer::sum);
            }
        }
    }

    /** At most {@value #PER_STRATEGY} of each technique, evenly spaced through the solve. */
    static List<Drill> sample(List<Drill> drills) {
        Map<StrategyEnum, List<Drill>> byStrategy = new EnumMap<>(StrategyEnum.class);
        for (Drill drill : drills) {
            byStrategy.computeIfAbsent(drill.strategy(), s -> new ArrayList<>()).add(drill);
        }
        List<Drill> kept = new ArrayList<>();
        for (List<Drill> ofStrategy : byStrategy.values()) {
            int n = ofStrategy.size();
            if (n <= PER_STRATEGY) {
                kept.addAll(ofStrategy);
                continue;
            }
            // First, last and evenly between: early boards are harder to scan, later ones quicker.
            for (int i = 0; i < PER_STRATEGY; i++) {
                kept.add(ofStrategy.get(i * (n - 1) / (PER_STRATEGY - 1)));
            }
        }
        return kept;
    }

    /** Deletes a drill nobody has tried; one somebody has is kept for their attempts, but retired. */
    private void retire(long drillId) {
        int deleted = jdbc.sql("""
                        DELETE FROM drills d
                        WHERE d.id = :id AND NOT EXISTS (SELECT 1 FROM drill_attempts a WHERE a.drill_id = d.id)
                        """)
                .param("id", drillId).update();
        if (deleted == 0) {
            jdbc.sql("UPDATE drills SET retired_at = :now WHERE id = :id")
                    .param("now", SqlTimes.utc(clock.instant()))
                    .param("id", drillId).update();
        }
    }

    /**
     * @return false if a retired drill holds the step already; the new cut's drill there is skipped,
     * rare enough not to matter
     */
    private boolean insert(long puzzleId, Drill drill) {
        return jdbc.sql("""
                        INSERT INTO drills (puzzle_id, step, strategy, board, notes, empty_cells, engine_version)
                        VALUES (:puzzleId, :step, :strategy, :board, :notes, :empty, :engineVersion)
                        ON CONFLICT (puzzle_id, step) DO NOTHING
                        """)
                .param("puzzleId", puzzleId)
                .param("step", drill.step())
                .param("strategy", drill.strategy().name())
                .param("board", Grids.encode(drill.board()))
                .param("notes", NoteMasks.encode(drill.notes()))
                .param("empty", drill.empty())
                .param("engineVersion", PidokuEngine.VERSION)
                .update() == 1;
    }
}
