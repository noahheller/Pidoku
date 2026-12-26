package dev.noahheller.pidoku.pidokuapi.daily;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.GeneratedPuzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.Puzzle;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleNotFoundException;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleUnavailableException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Reads and assigns daily puzzles: each day has one per difficulty in
 * {@link DailyProperties#difficulties()}. Players ask for their own local date; the injected
 * {@link Clock} (UTC) limits which dates are served.
 */
@Service
public class DailyPuzzleService {

    /** The first time zone to reach each date. Time zones run from UTC-12 to UTC+14. */
    private static final ZoneOffset EARLIEST_ZONE = ZoneOffset.ofHours(14);
    /** The last time zone to leave each date. */
    private static final ZoneOffset LATEST_ZONE = ZoneOffset.ofHours(-12);

    private final DailyPuzzleRepository dailies;
    private final PuzzleService puzzleService;
    private final List<Difficulty> difficulties;
    private final Clock clock;

    public DailyPuzzleService(DailyPuzzleRepository dailies, PuzzleService puzzleService,
                              DailyProperties properties, Clock clock) {
        this.dailies = dailies;
        this.puzzleService = puzzleService;
        this.difficulties = properties.difficulties();
        this.clock = clock;
    }

    /** The current UTC date: where the generator job starts filling slots. */
    public LocalDate today() {
        return LocalDate.now(clock);
    }

    /**
     * Whether {@code date} is "today" for a player somewhere right now. Time zones run from
     * UTC-12 to UTC+14, so that's any date from the one at UTC-12 to the one at UTC+14: yesterday,
     * today or tomorrow in UTC. Stops players from fetching dailies ahead of time.
     */
    public boolean isCurrentSomewhere(LocalDate date) {
        Instant now = clock.instant();
        LocalDate earliest = LocalDate.ofInstant(now, LATEST_ZONE);
        LocalDate latest = LocalDate.ofInstant(now, EARLIEST_ZONE);
        return !date.isBefore(earliest) && !date.isAfter(latest);
    }

    /**
     * Whether {@code date} has begun somewhere: it's today or in the past for a player in the
     * earliest time zone (UTC+14). Past dailies stay readable, through share links and
     * leaderboards; only future ones are hidden.
     */
    public boolean hasBegunSomewhere(LocalDate date) {
        return !date.isAfter(LocalDate.ofInstant(clock.instant(), EARLIEST_ZONE));
    }

    /** When {@code date} begins in the earliest time zone, so the first moment anyone could play its dailies. */
    public static Instant opensAt(LocalDate date) {
        return date.atStartOfDay(EARLIEST_ZONE).toInstant();
    }

    /** When {@code date} ends in the latest time zone, so the last moment it's today for anyone. */
    public static Instant closesAt(LocalDate date) {
        return date.plusDays(1).atStartOfDay(LATEST_ZONE).toInstant();
    }

    /** {@link #opensAt} in SQL, for a {@code date} expression: a {@code timestamptz}. */
    public static String opensAtSql(String date) {
        return "(" + date + " - interval '14 hours') AT TIME ZONE 'UTC'";
    }

    /** {@link #closesAt} in SQL, for a {@code date} expression: a {@code timestamptz}. */
    public static String closesAtSql(String date) {
        return "(" + date + " + interval '36 hours') AT TIME ZONE 'UTC'";
    }

    /**
     * The daily in one slot, if the date has begun somewhere and the slot is filled.
     */
    @Transactional(readOnly = true)
    public Optional<DailyPuzzle> inSlot(DailySlot slot) {
        return hasBegunSomewhere(slot.date()) ? dailies.findById(slot) : Optional.empty();
    }

    /**
     * One date's dailies in the configured difficulties, easiest first, with their puzzles loaded. If the generator job filled
     * only some of the date's slots, returns the ones it filled.
     *
     * @throws PuzzleNotFoundException    if the date isn't today anywhere in the world
     * @throws PuzzleUnavailableException if the date has no dailies at all
     */
    @Transactional(readOnly = true)
    public List<DailyPuzzle> forDate(LocalDate date) {
        if (!isCurrentSomewhere(date)) {
            throw new PuzzleNotFoundException("There are no daily puzzles for " + date
                    + ": it isn't that date anywhere right now. Check your device's date.");
        }
        // Only the configured difficulties: a date can also hold one that has since been dropped
        // from config (V7 left one on the dates it kept), and isComplete counts on this.
        List<DailyPuzzle> found = dailies.findAllWithPuzzle(date).stream()
                .filter(daily -> difficulties.contains(daily.getDifficulty()))
                .sorted(Comparator.comparing(DailyPuzzle::getDifficulty))
                .toList();
        if (found.isEmpty()) {
            throw new PuzzleUnavailableException("There are no daily puzzles for " + date + " yet.");
        }
        return found;
    }

    /** Whether these dailies cover every daily difficulty, so the date's response won't change again. */
    public boolean isComplete(List<DailyPuzzle> dateDailies) {
        return dateDailies.size() >= difficulties.size();
    }

    /**
     * Slots from {@code from} to {@code to} (both inclusive) that don't have a puzzle yet, for every
     * daily difficulty: earliest date first, then easiest difficulty first.
     */
    @Transactional(readOnly = true)
    public List<DailySlot> emptySlots(LocalDate from, LocalDate to) {
        Set<DailySlot> filled = dailies.findFilledSlots(from, to);
        List<DailySlot> empty = new ArrayList<>();
        for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
            for (Difficulty difficulty : difficulties) {
                DailySlot slot = new DailySlot(date, difficulty);
                if (!filled.contains(slot)) {
                    empty.add(slot);
                }
            }
        }
        return empty;
    }

    /**
     * Stores a newly generated puzzle and fills a slot with it, in one transaction.
     *
     * @throws IllegalArgumentException if the puzzle's difficulty isn't the slot's (nothing is stored)
     */
    @Transactional
    public DailyPuzzle fillWithNew(DailySlot slot, GeneratedPuzzle generated) {
        Puzzle puzzle = puzzleService.store(generated, PuzzleSource.DAILY);
        return dailies.save(new DailyPuzzle(slot, puzzle));
    }
}
