package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.NoteMasks;
import dev.noahheller.pidoku.pidokuapi.common.RollingLimit;
import dev.noahheller.pidoku.pidokuapi.common.RollingLimit.Remaining;
import dev.noahheller.pidoku.pidokuapi.common.SqlTimes;
import dev.noahheller.pidoku.pidokuapi.common.Strategies;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerLocks;
import dev.noahheller.pidoku.pidokuapi.player.SupportersOnlyException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.DrillFinishedException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.DrillLimitException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.DrillNotFoundException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.DrillOutdatedException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.InvalidDrillAnswerException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.LessonRequiredException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.NoComboException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeExceptions.NoDrillsException;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Combo;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Practice;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Result;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Step;
import dev.noahheller.pidoku.pidokuapi.practice.PracticeResponses.Technique;
import dev.noahheller.pidoku.pidokuapi.puzzle.CandidateRef;
import dev.noahheller.pidoku.pidokuapi.puzzle.Grids;
import dev.noahheller.pidoku.pidokuapi.puzzle.UnitRef;
import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.MoveExplainer;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.practice.DrillGrader;
import dev.noahheller.pidokuengine.practice.DrillGrader.Answer;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Practice mode: technique drills and lesson progress. Lessons are free and bundled with the
 * frontend; the server only records which ones a player has finished.
 *
 * <p>A technique's drills open once the player has finished its lesson, for supporters too: the
 * lesson is where they learn what the drill asks for.
 *
 * <p>Drills are free up to {@value #FREE_DRILLS} started in any 24 hours (a rolling window, so
 * there's no "today" to argue about) and unlimited for supporters. The count is kept here because
 * a limit the browser enforced would be no limit. A started drill counts whether or not it's
 * finished, and asking again for the same technique returns the unfinished one, so a reload
 * costs nothing.
 *
 * <p>Answers are graded by the engine's {@link DrillGrader} against the drill's board and notes:
 * any move the technique makes counts, not only the solver's.
 *
 * <p>Combo lessons ({@link ComboLessons}) are for supporters only, so the server hands them out
 * rather than the frontend bundling them. They're graded in the browser like the free lessons.
 */
@Service
public class PracticeService {

    public static final int FREE_DRILLS = 3;
    /** Hints a drill has before Show me. A drill solved after one isn't a first-try solve. */
    public static final int HINTS = 2;
    static final Duration WINDOW = Duration.ofHours(24);
    private static final RollingLimit LIMIT = new RollingLimit(FREE_DRILLS, WINDOW);
    /**
     * Drills tried per pick before giving up; each is checked against the engine as it is now.
     * Drills cut by the current engine come first and always pass, so only drills left from an
     * older one (before {@link DrillRefiller} has re-cut their puzzle) are ever skipped.
     */
    private static final int CANDIDATES = 20;

    /**
     * A drill attempt with its board.
     *
     * @param strategy null if the stored technique is one the engine no longer has
     */
    private record Open(long attemptId, StrategyEnum strategy, int size, String board, String notes,
                        String solution, int wrongTries, int hintsUsed, boolean finished) {

        SolverSearchState state() {
            return Drill.state(new PidokuRules(size), Grids.toGrid(Grids.toCells(board), size), NoteMasks.decode(notes));
        }

        /**
         * The move to show for the drill. Empty if an engine change has left its technique nothing
         * to do on the board, or the technique is gone: then it can't be answered.
         */
        Optional<Move> modelMove(SolverSearchState state) {
            return strategy == null ? Optional.empty() : DrillGrader.modelMove(state, strategy);
        }

        PracticeResponses.Drill response(boolean repeat, Integer drillsLeft) {
            return new PracticeResponses.Drill(attemptId, strategy.name(), size, Grids.toCells(board),
                    NoteMasks.decode(notes), wrongTries, repeat, drillsLeft, area(strategy, state()), hintsUsed);
        }
    }

    private record Candidate(long drillId, int size, String board, String notes) {

        SolverSearchState state() {
            return Drill.state(new PidokuRules(size), Grids.toGrid(Grids.toCells(board), size), NoteMasks.decode(notes));
        }
    }

    private final JdbcClient jdbc;
    private final PlayerLocks playerLocks;
    private final Clock clock;
    private final ComboLessons combos;

    PracticeService(JdbcClient jdbc, PlayerLocks playerLocks, Clock clock, ComboLessons combos) {
        this.jdbc = jdbc;
        this.playerLocks = playerLocks;
        this.clock = clock;
        this.combos = combos;
    }

    @Transactional(readOnly = true)
    public Practice practice(Player player) {
        Instant now = clock.instant();
        Set<String> lessons = new HashSet<>(jdbc.sql("SELECT strategy FROM lesson_completions WHERE player_id = :player")
                .param("player", player.getId()).query(String.class).list());
        Set<String> available = new HashSet<>(jdbc.sql("SELECT DISTINCT strategy FROM drills WHERE retired_at IS NULL")
                .query(String.class).list());
        Map<String, int[]> counts = new HashMap<>();
        jdbc.sql("""
                        SELECT strategy,
                               count(*) FILTER (WHERE finished_at IS NOT NULL) AS tried,
                               count(*) FILTER (WHERE outcome = 'CORRECT') AS solved,
                               count(*) FILTER (WHERE outcome = 'CORRECT' AND wrong_tries = 0 AND hints_used = 0) AS first_try
                        FROM drill_attempts WHERE player_id = :player GROUP BY strategy
                        """)
                .param("player", player.getId())
                .query((rs, n) -> Map.entry(rs.getString("strategy"),
                        new int[]{rs.getInt("tried"), rs.getInt("solved"), rs.getInt("first_try")}))
                .list()
                .forEach(e -> counts.put(e.getKey(), e.getValue()));
        List<Technique> techniques = new ArrayList<>();
        for (StrategyEnum strategy : StrategyEnum.values()) {
            int[] c = counts.getOrDefault(strategy.name(), new int[3]);
            techniques.add(new Technique(strategy.name(), lessons.contains(strategy.name()),
                    available.contains(strategy.name()), c[0], c[1], c[2]));
        }
        List<Combo> comboList = combos.strategies().stream()
                .map(s -> new Combo(s.name(), s.getTier().name(), lessons.contains(ComboLessons.completionKey(s))))
                .toList();
        Remaining drills = remaining(player, now);
        return new Practice(techniques, FREE_DRILLS, drills.left(), drills.nextAt(),
                player.isSupporter(now), comboList);
    }

    /**
     * The technique's combo lesson, for a supporter.
     *
     * @throws SupportersOnlyException if the player isn't one
     * @throws NoComboException        if the technique has no combo lesson
     */
    public JsonNode combo(Player player, StrategyEnum strategy) {
        if (!player.isSupporter(clock.instant())) throw new SupportersOnlyException("Combo lessons are a thank-you for supporters.");
        return combos.combo(strategy).orElseThrow(() -> new NoComboException(strategy));
    }

    /** Records the technique's combo lesson as finished; doing it again changes nothing. Supporters only, as {@link #combo}. */
    @Transactional
    public void completeCombo(Player player, StrategyEnum strategy) {
        combo(player, strategy);
        complete(player, ComboLessons.completionKey(strategy));
    }

    /**
     * The player's unfinished drill of the technique, or a new one: one they haven't seen if
     * there is any, else the one they saw longest ago. An unfinished one that an engine change has
     * left unanswerable is dropped (and doesn't count toward the limit), and a new one handed out.
     *
     * @throws LessonRequiredException if they haven't finished the technique's lesson
     * @throws DrillLimitException     if they're out of free drills (only for a new one)
     * @throws NoDrillsException       if there are no drills of the technique
     */
    @Transactional
    public PracticeResponses.Drill start(Player player, StrategyEnum strategy) {
        Instant now = clock.instant();
        // One start at a time per player, so two at once can't both take the last free drill.
        playerLocks.lock(player.getId());
        if (!lessonDone(player, strategy.name())) throw new LessonRequiredException(strategy);

        Optional<Open> open = openAttempt(player, strategy);
        if (open.isPresent()) {
            if (open.get().modelMove(open.get().state()).isPresent()) return open.get().response(false, remaining(player, now).left());
            jdbc.sql("DELETE FROM drill_attempts WHERE id = :id").param("id", open.get().attemptId()).update();
        }

        Remaining drills = remaining(player, now);
        if (drills.none()) throw new DrillLimitException(drills.nextAt());

        boolean repeat = false;
        Optional<Candidate> drill = pick(unseen(player, strategy), strategy);
        if (drill.isEmpty()) {
            repeat = true;
            drill = pick(seenLongestAgo(player, strategy), strategy);
        }
        if (drill.isEmpty()) throw new NoDrillsException(strategy);

        long attemptId = jdbc.sql("""
                        INSERT INTO drill_attempts (player_id, drill_id, strategy, started_at)
                        VALUES (:player, :drill, :strategy, :now) RETURNING id
                        """)
                .param("player", player.getId())
                .param("drill", drill.get().drillId())
                .param("strategy", strategy.name())
                .param("now", SqlTimes.utc(now))
                .query(Long.class).single();
        Candidate c = drill.get();
        Integer left = drills.left() == null ? null : drills.left() - 1;
        return new PracticeResponses.Drill(attemptId, strategy.name(), c.size(), Grids.toCells(c.board()),
                NoteMasks.decode(c.notes()), 0, repeat, left, area(strategy, c.state()), 0);
    }

    /**
     * Grades an answer: a digit for a cell ({@code cell} and {@code digit}), or candidates to
     * remove ({@code eliminations}), not both. A correct one finishes the drill and comes with its
     * explanation; any other counts as a wrong try.
     *
     * @throws DrillNotFoundException      if the player has no drill attempt with the id
     * @throws DrillFinishedException      if it's already finished
     * @throws DrillOutdatedException      if an engine change has left it unanswerable
     * @throws InvalidDrillAnswerException if the answer doesn't fit the board
     */
    @Transactional
    public Result answer(Player player, long attemptId, Integer cell, Integer digit, List<CandidateRef> eliminations) {
        Open open = lockAttempt(player, attemptId);
        if (open.finished()) throw new DrillFinishedException();
        Answer answer = toAnswer(cell, digit, eliminations, open.size());
        SolverSearchState state = open.state();
        if (open.modelMove(state).isEmpty()) throw new DrillOutdatedException();
        int[][] solution = Grids.toGrid(Grids.toCells(open.solution()), open.size());
        DrillGrader.Result result;
        try {
            result = DrillGrader.grade(state, open.strategy(), solution, answer);
        } catch (IllegalArgumentException e) {
            throw new InvalidDrillAnswerException(e.getMessage());
        }
        if (result.verdict() == DrillGrader.Verdict.CORRECT) {
            finish(attemptId, "CORRECT");
            return new Result(result.verdict().name(), open.wrongTries(), explain(open, result.move(), state));
        }
        jdbc.sql("UPDATE drill_attempts SET wrong_tries = wrong_tries + 1 WHERE id = :id").param("id", attemptId).update();
        return new Result(result.verdict().name(), open.wrongTries() + 1, null);
    }

    /**
     * A hint on an unfinished drill: records that the player has looked at {@code level} hints
     * (asking again for one already seen changes nothing) and returns the move, which the app
     * reveals a level at a time.
     *
     * @throws DrillNotFoundException      if the player has no drill attempt with the id
     * @throws DrillFinishedException      if it's already finished
     * @throws DrillOutdatedException      if an engine change has left it unanswerable
     * @throws InvalidDrillAnswerException if {@code level} isn't 1 to {@link #HINTS}
     */
    @Transactional
    public PracticeResponses.Hint hint(Player player, long attemptId, int level) {
        if (level < 1 || level > HINTS) throw new InvalidDrillAnswerException("A hint's level is 1 to " + HINTS + ".");
        Open open = lockAttempt(player, attemptId);
        if (open.finished()) throw new DrillFinishedException();
        SolverSearchState state = open.state();
        Move move = open.modelMove(state).orElseThrow(DrillOutdatedException::new);
        int used = Math.max(open.hintsUsed(), level);
        jdbc.sql("UPDATE drill_attempts SET hints_used = :used WHERE id = :id").param("used", used).param("id", attemptId).update();
        return new PracticeResponses.Hint(used, explain(open, move, state));
    }

    /**
     * Gives up on a drill and shows the move to learn from. On a drill already finished it only
     * shows the move again.
     *
     * @throws DrillNotFoundException if the player has no drill attempt with the id
     */
    @Transactional
    public Result reveal(Player player, long attemptId) {
        Open open = lockAttempt(player, attemptId);
        if (!open.finished()) finish(attemptId, "REVEALED");
        SolverSearchState state = open.state();
        Step step = open.modelMove(state).map(m -> explain(open, m, state)).orElse(null);
        return new Result("REVEALED", open.wrongTries(), step);
    }

    /** Records the technique's lesson as finished; doing it again changes nothing. */
    @Transactional
    public void completeLesson(Player player, StrategyEnum strategy) {
        complete(player, strategy.name());
    }

    private boolean lessonDone(Player player, String lesson) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM lesson_completions WHERE player_id = :player AND strategy = :lesson)")
                .param("player", player.getId())
                .param("lesson", lesson)
                .query(Boolean.class)
                .single();
    }

    /** A lesson finished: a technique's, or a combo's ({@link ComboLessons#completionKey}). */
    private void complete(Player player, String lesson) {
        jdbc.sql("""
                        INSERT INTO lesson_completions (player_id, strategy, completed_at) VALUES (:player, :strategy, :now)
                        ON CONFLICT DO NOTHING
                        """)
                .param("player", player.getId())
                .param("strategy", lesson)
                .param("now", SqlTimes.utc(clock.instant()))
                .update();
    }

    /** The answer as the engine's grader takes it, cells turned from row-major indices into positions. */
    private static Answer toAnswer(Integer cell, Integer digit, List<CandidateRef> eliminations, int size) {
        boolean place = cell != null || digit != null;
        if (place == (eliminations != null)) {
            throw new InvalidDrillAnswerException("Send either a cell and a digit, or eliminations.");
        }
        if (place) {
            if (cell == null || digit == null) throw new InvalidDrillAnswerException("A placement needs both a cell and a digit.");
            if (!new PidokuRules(size).isPlayableValue(digit)) throw new InvalidDrillAnswerException(digit + " isn't a Pidoku digit.");
            return new DrillGrader.Place(position(cell, size), digit);
        }
        return new DrillGrader.Remove(eliminations.stream()
                .map(c -> new Move.Candidate(position(c.cell(), size), c.digit()))
                .toList());
    }

    private static BoardPosition position(int cell, int size) {
        if (cell < 0 || cell >= size * size) throw new InvalidDrillAnswerException("There's no cell " + cell + ".");
        return BoardPosition.ofIndex(cell, size);
    }

    /** How many drills the player can still start. */
    private Remaining remaining(Player player, Instant now) {
        if (player.isSupporter(now)) return Remaining.UNLIMITED;
        return LIMIT.remaining(jdbc.sql("""
                        SELECT started_at FROM drill_attempts
                        WHERE player_id = :player AND started_at > :since ORDER BY started_at
                        """)
                .param("player", player.getId())
                .param("since", SqlTimes.utc(LIMIT.since(now)))
                .query(SqlTimes::onlyInstant).list());
    }

    private Optional<Open> openAttempt(Player player, StrategyEnum strategy) {
        return jdbc.sql(ATTEMPT_SELECT + " WHERE a.player_id = :player AND a.strategy = :strategy AND a.finished_at IS NULL")
                .param("player", player.getId())
                .param("strategy", strategy.name())
                .query(PracticeService::open).optional();
    }

    private Open lockAttempt(Player player, long attemptId) {
        return jdbc.sql(ATTEMPT_SELECT + " WHERE a.id = :id AND a.player_id = :player FOR UPDATE OF a")
                .param("id", attemptId)
                .param("player", player.getId())
                .query(PracticeService::open).optional()
                .orElseThrow(() -> new DrillNotFoundException(attemptId));
    }

    private static final String ATTEMPT_SELECT = """
            SELECT a.id, a.strategy, a.wrong_tries, a.hints_used, a.finished_at IS NOT NULL AS finished,
                   d.board, d.notes, p.size, p.solution
            FROM drill_attempts a JOIN drills d ON d.id = a.drill_id JOIN puzzles p ON p.id = d.puzzle_id
            """;

    private static Open open(ResultSet rs, int row) throws SQLException {
        return new Open(rs.getLong("id"), Strategies.find(rs.getString("strategy")).orElse(null), rs.getInt("size"),
                rs.getString("board"), rs.getString("notes"), rs.getString("solution"),
                rs.getInt("wrong_tries"), rs.getInt("hints_used"), rs.getBoolean("finished"));
    }

    private List<Candidate> unseen(Player player, StrategyEnum strategy) {
        return jdbc.sql("""
                        SELECT d.id, p.size, d.board, d.notes FROM drills d JOIN puzzles p ON p.id = d.puzzle_id
                        WHERE d.strategy = :strategy AND d.retired_at IS NULL
                          AND NOT EXISTS (SELECT 1 FROM drill_attempts a WHERE a.player_id = :player AND a.drill_id = d.id)
                        ORDER BY d.engine_version = :version DESC, random() LIMIT :limit
                        """)
                .param("strategy", strategy.name())
                .param("version", PidokuEngine.VERSION)
                .param("player", player.getId())
                .param("limit", CANDIDATES)
                .query(PracticeService::candidate).list();
    }

    private List<Candidate> seenLongestAgo(Player player, StrategyEnum strategy) {
        return jdbc.sql("""
                        SELECT d.id, p.size, d.board, d.notes
                        FROM drills d JOIN puzzles p ON p.id = d.puzzle_id
                        JOIN (SELECT drill_id, max(started_at) AS last FROM drill_attempts
                              WHERE player_id = :player AND strategy = :strategy GROUP BY drill_id) seen
                          ON seen.drill_id = d.id
                        WHERE d.retired_at IS NULL
                        ORDER BY seen.last LIMIT :limit
                        """)
                .param("strategy", strategy.name())
                .param("player", player.getId())
                .param("limit", CANDIDATES)
                .query(PracticeService::candidate).list();
    }

    private static Candidate candidate(ResultSet rs, int row) throws SQLException {
        return new Candidate(rs.getLong("id"), rs.getInt("size"), rs.getString("board"), rs.getString("notes"));
    }

    /**
     * The first drill whose board still needs the technique. A drill made by an older engine might
     * not, once strategies or their order change; it's skipped rather than served ungradeable.
     */
    private static Optional<Candidate> pick(List<Candidate> candidates, StrategyEnum strategy) {
        return candidates.stream()
                .filter(c -> HumanPidokuSolver.nextMove(c.state()).map(next -> next.strategy() == strategy).orElse(false))
                .findFirst();
    }

    /** Where to look on a drill's board: the units of the move the solver would make. */
    private static List<UnitRef> area(StrategyEnum strategy, SolverSearchState state) {
        return DrillGrader.modelMove(state, strategy)
                .map(move -> Step.units(MoveExplainer.explain(strategy, move, state)))
                .orElse(List.of());
    }

    private void finish(long attemptId, String outcome) {
        jdbc.sql("UPDATE drill_attempts SET finished_at = :now, outcome = :outcome WHERE id = :id")
                .param("now", SqlTimes.utc(clock.instant()))
                .param("outcome", outcome)
                .param("id", attemptId)
                .update();
    }

    private static Step explain(Open open, Move move, SolverSearchState before) {
        return Step.from(MoveExplainer.explain(open.strategy(), move, before), open.size());
    }
}
