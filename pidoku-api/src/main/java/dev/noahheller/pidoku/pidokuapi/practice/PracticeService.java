package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidoku.pidokuapi.common.RollingLimit;
import dev.noahheller.pidoku.pidokuapi.common.RollingLimit.Remaining;
import dev.noahheller.pidoku.pidokuapi.player.Player;
import dev.noahheller.pidoku.pidokuapi.player.PlayerLocks;
import dev.noahheller.pidoku.pidokuapi.player.SupportersOnlyException;
import dev.noahheller.pidoku.pidokuapi.practice.DrillRepository.DrillAttemptRow;
import dev.noahheller.pidoku.pidokuapi.practice.DrillRepository.DrillRow;
import dev.noahheller.pidoku.pidokuapi.practice.DrillRepository.Outcome;
import dev.noahheller.pidoku.pidokuapi.practice.DrillRepository.ProgressRow;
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
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.explain.MoveExplainer;
import dev.noahheller.pidokuengine.practice.Drill;
import dev.noahheller.pidokuengine.practice.DrillGrader;
import dev.noahheller.pidokuengine.practice.DrillGrader.Answer;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.strategy.Move;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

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

    private final DrillRepository drills;
    private final PlayerLocks playerLocks;
    private final Clock clock;
    private final ComboLessons combos;

    PracticeService(DrillRepository drills, PlayerLocks playerLocks, Clock clock, ComboLessons combos) {
        this.drills = drills;
        this.playerLocks = playerLocks;
        this.clock = clock;
        this.combos = combos;
    }

    @Transactional(readOnly = true)
    public Practice practice(Player player) {
        Instant now = clock.instant();
        Set<String> lessons = drills.finishedLessons(player.getId());
        Set<String> available = drills.techniquesWithDrills();
        Map<String, ProgressRow> progress = drills.progress(player.getId()).stream()
                .collect(Collectors.toMap(ProgressRow::strategy, Function.identity()));
        List<Technique> techniques = Arrays.stream(StrategyEnum.values())
                .map(StrategyEnum::name)
                .map(name -> {
                    ProgressRow done = progress.getOrDefault(name, new ProgressRow(name, 0, 0, 0));
                    return new Technique(name, lessons.contains(name), available.contains(name), done.tried(), done.solved(),
                            done.firstTry());
                })
                .toList();
        List<Combo> comboList = combos.strategies().stream()
                .map(s -> new Combo(s.name(), s.getTier().name(), lessons.contains(ComboLessons.completionKey(s))))
                .toList();
        Remaining remaining = remaining(player, now);
        return new Practice(techniques, FREE_DRILLS, remaining.left(), remaining.nextAt(), player.isSupporter(now), comboList);
    }

    /**
     * The technique's combo lesson, for a supporter.
     *
     * @throws SupportersOnlyException if the player isn't one
     * @throws NoComboException        if the technique has no combo lesson
     */
    public JsonNode combo(Player player, StrategyEnum strategy) {
        if (!player.isSupporter(clock.instant())) {
            throw new SupportersOnlyException("Combo lessons are a thank-you for supporters.");
        }
        return combos.combo(strategy).orElseThrow(() -> new NoComboException(strategy));
    }

    /** Records the technique's combo lesson as finished; doing it again changes nothing. Supporters only, as {@link #combo}. */
    @Transactional
    public void completeCombo(Player player, StrategyEnum strategy) {
        combo(player, strategy);
        drills.finishLesson(player.getId(), ComboLessons.completionKey(strategy), clock.instant());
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
        if (!drills.hasFinishedLesson(player.getId(), strategy.name())) {
            throw new LessonRequiredException(strategy);
        }

        Optional<DrillAttemptRow> open = drills.findOpen(player.getId(), strategy);
        if (open.isPresent()) {
            DrillAttemptRow attempt = open.get();
            if (modelMove(attempt, attempt.board().state()).isPresent()) {
                return response(attempt.id(), strategy, attempt.board(), attempt.wrongTries(), false,
                        remaining(player, now).left(), attempt.hintsUsed());
            }
            drills.deleteAttempt(attempt.id());
        }

        Remaining remaining = remaining(player, now);
        if (remaining.none()) {
            throw new DrillLimitException(remaining.nextAt());
        }

        Optional<DrillRow> unseen = pick(drills.unseen(player.getId(), strategy, CANDIDATES), strategy);
        DrillRow drill = unseen.or(() -> pick(drills.seenLongestAgo(player.getId(), strategy, CANDIDATES), strategy))
                .orElseThrow(() -> new NoDrillsException(strategy));
        long attemptId = drills.insertAttempt(player.getId(), drill.id(), strategy, now);
        Integer left = remaining.left() == null ? null : remaining.left() - 1;
        return response(attemptId, strategy, drill.board(), 0, unseen.isEmpty(), left, 0);
    }

    private static PracticeResponses.Drill response(long attemptId, StrategyEnum strategy, DrillBoard board, int wrongTries,
                                                    boolean repeat, Integer drillsLeft, int hintsUsed) {
        return new PracticeResponses.Drill(attemptId, strategy.name(), board.size(), board.cells(), board.noteMasks(),
                wrongTries, repeat, drillsLeft, area(strategy, board.state()), hintsUsed);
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
        DrillAttemptRow attempt = lockUnfinished(player, attemptId);
        int size = attempt.board().size();
        Answer answer = toAnswer(cell, digit, eliminations, size);
        SolverSearchState state = attempt.board().state();
        if (modelMove(attempt, state).isEmpty()) {
            throw new DrillOutdatedException();
        }
        int[][] solution = Grids.toGrid(Grids.toCells(attempt.solution()), size);
        DrillGrader.Result result;
        try {
            result = DrillGrader.grade(state, attempt.strategy(), solution, answer);
        } catch (IllegalArgumentException e) {
            throw new InvalidDrillAnswerException(e.getMessage());
        }
        if (result.verdict() == DrillGrader.Verdict.CORRECT) {
            drills.finishAttempt(attemptId, Outcome.CORRECT, clock.instant());
            return new Result(result.verdict().name(), attempt.wrongTries(), explain(attempt, result.move(), state));
        }
        drills.addWrongTry(attemptId);
        return new Result(result.verdict().name(), attempt.wrongTries() + 1, null);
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
        if (level < 1 || level > HINTS) {
            throw new InvalidDrillAnswerException("A hint's level is 1 to " + HINTS + ".");
        }
        DrillAttemptRow attempt = lockUnfinished(player, attemptId);
        SolverSearchState state = attempt.board().state();
        Move move = modelMove(attempt, state).orElseThrow(DrillOutdatedException::new);
        int used = Math.max(attempt.hintsUsed(), level);
        drills.setHintsUsed(attemptId, used);
        return new PracticeResponses.Hint(used, explain(attempt, move, state));
    }

    /**
     * Gives up on a drill and shows the move to learn from. On a drill already finished it only
     * shows the move again.
     *
     * @throws DrillNotFoundException if the player has no drill attempt with the id
     */
    @Transactional
    public Result reveal(Player player, long attemptId) {
        DrillAttemptRow attempt = lock(player, attemptId);
        if (!attempt.finished()) {
            drills.finishAttempt(attemptId, Outcome.REVEALED, clock.instant());
        }
        SolverSearchState state = attempt.board().state();
        Step step = modelMove(attempt, state).map(m -> explain(attempt, m, state)).orElse(null);
        return new Result("REVEALED", attempt.wrongTries(), step);
    }

    /** Records the technique's lesson as finished; doing it again changes nothing. */
    @Transactional
    public void completeLesson(Player player, StrategyEnum strategy) {
        drills.finishLesson(player.getId(), strategy.name(), clock.instant());
    }

    /** @throws DrillNotFoundException if the player has no drill attempt with the id */
    private DrillAttemptRow lock(Player player, long attemptId) {
        return drills.lockAttempt(player.getId(), attemptId).orElseThrow(() -> new DrillNotFoundException(attemptId));
    }

    /**
     * @throws DrillNotFoundException if the player has no drill attempt with the id
     * @throws DrillFinishedException if it's already finished
     */
    private DrillAttemptRow lockUnfinished(Player player, long attemptId) {
        DrillAttemptRow attempt = lock(player, attemptId);
        if (attempt.finished()) {
            throw new DrillFinishedException();
        }
        return attempt;
    }

    /** The answer as the engine's grader takes it, cells turned from row-major indices into positions. */
    private static Answer toAnswer(Integer cell, Integer digit, List<CandidateRef> eliminations, int size) {
        boolean place = cell != null || digit != null;
        if (place == (eliminations != null)) {
            throw new InvalidDrillAnswerException("Send either a cell and a digit, or eliminations.");
        }
        if (place) {
            if (cell == null || digit == null) {
                throw new InvalidDrillAnswerException("A placement needs both a cell and a digit.");
            }
            if (!new PidokuRules(size).isPlayableValue(digit)) {
                throw new InvalidDrillAnswerException(digit + " isn't a Pidoku digit.");
            }
            return new DrillGrader.Place(position(cell, size), digit);
        }
        return new DrillGrader.Remove(eliminations.stream()
                .map(c -> new Move.Candidate(position(c.cell(), size), c.digit()))
                .toList());
    }

    private static BoardPosition position(int cell, int size) {
        if (cell < 0 || cell >= size * size) {
            throw new InvalidDrillAnswerException("There's no cell " + cell + ".");
        }
        return BoardPosition.ofIndex(cell, size);
    }

    /** How many drills the player can still start. */
    private Remaining remaining(Player player, Instant now) {
        if (player.isSupporter(now)) {
            return Remaining.UNLIMITED;
        }
        return LIMIT.remaining(drills.startedAfter(player.getId(), LIMIT.since(now)));
    }

    /**
     * The first drill whose board still needs the technique. A drill made by an older engine might
     * not, once strategies or their order change; it's skipped rather than served ungradeable.
     */
    private static Optional<DrillRow> pick(List<DrillRow> candidates, StrategyEnum strategy) {
        return candidates.stream()
                .filter(c -> HumanPidokuSolver.nextMove(c.board().state()).map(next -> next.strategy() == strategy).orElse(false))
                .findFirst();
    }

    /**
     * The move to show for the drill. Empty if an engine change has left its technique nothing to do
     * on the board, or the technique is gone: then it can't be answered.
     */
    private static Optional<Move> modelMove(DrillAttemptRow attempt, SolverSearchState state) {
        return attempt.strategy() == null ? Optional.empty() : DrillGrader.modelMove(state, attempt.strategy());
    }

    /** Where to look on a drill's board: the units of the move the solver would make. */
    private static List<UnitRef> area(StrategyEnum strategy, SolverSearchState state) {
        return DrillGrader.modelMove(state, strategy)
                .map(move -> Step.units(MoveExplainer.explain(strategy, move, state)))
                .orElse(List.of());
    }

    private static Step explain(DrillAttemptRow attempt, Move move, SolverSearchState before) {
        return Step.from(MoveExplainer.explain(attempt.strategy(), move, before), attempt.board().size());
    }
}
