package dev.noahheller.pidoku.pidokuapi.daily;

import dev.noahheller.pidoku.pidokuapi.puzzle.Difficulty;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleRepository;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleService;
import dev.noahheller.pidoku.pidokuapi.puzzle.PuzzleSource;
import dev.noahheller.pidoku.pidokuapi.support.IntegrationTest;
import dev.noahheller.pidoku.pidokuapi.support.TestPuzzles;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DailyPuzzleServiceTest extends IntegrationTest {

    private static final LocalDate DATE = LocalDate.of(2026, 12, 1);
    private static final DailySlot EASY_SLOT = new DailySlot(DATE, Difficulty.EASY);
    private static final DailySlot HARD_SLOT = new DailySlot(DATE, Difficulty.HARD);

    @Autowired
    DailyPuzzleService dailyPuzzleService;

    @Autowired
    PuzzleService puzzleService;

    @Autowired
    PuzzleRepository puzzles;

    @Autowired
    DailyPuzzleRepository dailies;

    @Test
    void theSqlDailyWindowMatchesTheJavaOne() {
        for (LocalDate date : new LocalDate[]{DATE, LocalDate.of(2026, 12, 31), LocalDate.of(2028, 2, 29)}) {
            OffsetDateTime opens = jdbc.queryForObject("SELECT " + DailyPuzzleService.opensAtSql("CAST(? AS date)"),
                    OffsetDateTime.class, date);
            OffsetDateTime closes = jdbc.queryForObject("SELECT " + DailyPuzzleService.closesAtSql("CAST(? AS date)"),
                    OffsetDateTime.class, date);

            assertThat(opens.toInstant()).as("opens %s", date).isEqualTo(DailyPuzzleService.opensAt(date));
            assertThat(closes.toInstant()).as("closes %s", date).isEqualTo(DailyPuzzleService.closesAt(date));
        }
        // Midnight at UTC+14 to midnight at UTC-12: 50 hours in which it's that date somewhere.
        assertThat(Duration.between(DailyPuzzleService.opensAt(DATE), DailyPuzzleService.closesAt(DATE))).hasHours(50);
    }

    @Test
    void fillWithNewStoresThePuzzleAsADaily() {
        DailyPuzzle daily = dailyPuzzleService.fillWithNew(EASY_SLOT, TestPuzzles.generated(Difficulty.EASY));

        assertThat(puzzles.findById(daily.getPuzzle().getId()).orElseThrow().getSource()).isEqualTo(PuzzleSource.DAILY);
        assertThat(dailies.findById(EASY_SLOT)).isPresent();
    }

    @Test
    void aDateHoldsOneDailyPerDifficulty() {
        dailyPuzzleService.fillWithNew(new DailySlot(DATE, Difficulty.EASY), TestPuzzles.generated(Difficulty.EASY));
        dailyPuzzleService.fillWithNew(new DailySlot(DATE, Difficulty.MEDIUM), TestPuzzles.generated(Difficulty.MEDIUM));
        dailyPuzzleService.fillWithNew(new DailySlot(DATE, Difficulty.HARD), TestPuzzles.generated(Difficulty.HARD));

        assertThat(dailies.findAllWithPuzzle(DATE)).hasSize(3);
    }

    @Test
    void aSlotCanOnlyBeFilledOnce() {
        dailyPuzzleService.fillWithNew(EASY_SLOT, TestPuzzles.generated(Difficulty.EASY));

        assertThatThrownBy(() -> dailyPuzzleService.fillWithNew(EASY_SLOT, TestPuzzles.generated(Difficulty.EASY)))
                .isInstanceOf(DataIntegrityViolationException.class);
        // The failed fill rolled back, so its puzzle wasn't stored either.
        assertThat(puzzles.count()).isOne();
    }

    @Test
    void aPuzzleOnlyFillsASlotOfItsOwnDifficulty() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> dailyPuzzleService.fillWithNew(EASY_SLOT, TestPuzzles.generated(Difficulty.HARD)))
                .withMessageContaining("hard puzzle can't fill the easy daily slot");
        assertThat(puzzles.count()).isZero();
    }

    @Test
    void databaseAlsoRefusesAPuzzleOfTheWrongDifficulty() {
        long hardId = puzzleService.store(TestPuzzles.generated(Difficulty.HARD), PuzzleSource.DAILY).getId();

        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO daily_puzzles (puzzle_date, difficulty, puzzle_id) VALUES (?, 'EASY', ?)", DATE, hardId))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("daily_puzzles_puzzle_fkey");
    }

    @Test
    void emptySlotsListsEveryDailyDifficultyForEachDateThatLacksIt() {
        dailyPuzzleService.fillWithNew(new DailySlot(DATE, Difficulty.MEDIUM), TestPuzzles.generated(Difficulty.MEDIUM));

        // application.properties: easy, medium, hard, expert and fiendish.
        assertThat(dailyPuzzleService.emptySlots(DATE, DATE.plusDays(1))).containsExactly(
                new DailySlot(DATE, Difficulty.EASY),
                new DailySlot(DATE, Difficulty.HARD),
                new DailySlot(DATE, Difficulty.EXPERT),
                new DailySlot(DATE, Difficulty.FIENDISH),
                new DailySlot(DATE.plusDays(1), Difficulty.EASY),
                new DailySlot(DATE.plusDays(1), Difficulty.MEDIUM),
                new DailySlot(DATE.plusDays(1), Difficulty.HARD),
                new DailySlot(DATE.plusDays(1), Difficulty.EXPERT),
                new DailySlot(DATE.plusDays(1), Difficulty.FIENDISH));
    }
}
