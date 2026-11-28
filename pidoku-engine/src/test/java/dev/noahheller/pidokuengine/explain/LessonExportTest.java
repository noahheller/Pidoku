package dev.noahheller.pidokuengine.explain;

import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LessonExportTest {

    /** Gradle runs the engine's tests from pidoku-engine/. */
    private static final Path LESSONS = Path.of("../pidoku-frontend/src/practice/lessons.json");
    private static final Path COMBOS = Path.of("../pidoku-api/src/main/resources/practice/combos.json");

    @Test
    void theFrontendsLessonsAreWhatTheEngineWouldWrite() throws IOException {
        assertTrue(Files.exists(LESSONS), "Missing " + LESSONS.toAbsolutePath());
        assertEquals(LessonExport.json(), Files.readString(LESSONS, StandardCharsets.UTF_8),
                "The lessons are out of date: run ./gradlew :pidoku-engine:exportLessons");
    }

    @Test
    void theApisCombosAreWhatTheEngineWouldWrite() throws IOException {
        assertTrue(Files.exists(COMBOS), "Missing " + COMBOS.toAbsolutePath());
        assertEquals(LessonExport.combosJson(), Files.readString(COMBOS, StandardCharsets.UTF_8),
                "The combo lessons are out of date: run ./gradlew :pidoku-engine:exportLessons");
    }

    @Test
    void everyEliminationTechniqueButTheQuadsHasACombo() {
        Set<StrategyEnum> expected = EnumSet.allOf(StrategyEnum.class);
        expected.removeIf(StrategyEnum::placesDigits);
        expected.removeAll(Set.of(StrategyEnum.NAKED_QUAD, StrategyEnum.HIDDEN_QUAD));
        assertEquals(expected, LessonExport.COMBOS.keySet());
        LessonExport.COMBOS.values().forEach(boards -> assertEquals(4, boards.size()));
    }

    @Test
    void everyTechniqueButTheQuadsHasAnExampleAndThreeToTry() {
        Set<StrategyEnum> expected = EnumSet.allOf(StrategyEnum.class);
        expected.removeAll(Set.of(StrategyEnum.NAKED_QUAD, StrategyEnum.HIDDEN_QUAD));
        assertEquals(expected, LessonExport.BOARDS.keySet());
        LessonExport.BOARDS.values().forEach(boards -> assertEquals(4, boards.size()));
    }
}
