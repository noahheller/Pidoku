package dev.noahheller.pidokuengine.golden;

import dev.noahheller.pidokuengine.comparison.SolveComparison;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Analyzed;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Tip;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Unstuck;
import dev.noahheller.pidokuengine.comparison.SolveComparison.Why;
import dev.noahheller.pidokuengine.comparison.SolvePatterns.Outcome;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

/**
 * The engine still produces exactly the saved outputs (see {@link GoldenExport}). A failure means
 * generation, scoring, a strategy, an explanation or the solve comparison changed. If that was the point of the change,
 * regenerate the files; if it was meant to be a pure refactor, it isn't one.
 */
class GoldenTest {

    private static final String UPDATE = "\nOnly if the change is intended: run ./gradlew :pidoku-engine:updateGolden"
            + " (and bump the engine version if generation or scoring changed).";

    @Test
    void generationMatchesTheGoldenFile() throws IOException {
        assertTrue(Files.exists(GoldenExport.GENERATION), "Missing " + GoldenExport.GENERATION.toAbsolutePath() + UPDATE);
        List<GoldenExport.GenerationCase> expected =
                GoldenExport.readGeneration(Files.readString(GoldenExport.GENERATION, StandardCharsets.UTF_8));
        List<GoldenExport.GenerationCase> actual = GoldenExport.generationCases();

        assertEquals(expected.size(), actual.size(), "number of generated cases" + UPDATE);
        List<String> differences = new ArrayList<>();
        for (int i = 0; i < expected.size(); i++) {
            GoldenExport.GenerationCase e = expected.get(i);
            GoldenExport.GenerationCase a = actual.get(i);
            String label = e.profile() + " seed " + e.seed() + ": ";
            if (!e.equals(a)) differences.add(label + firstDifference(e, a));
        }
        if (!differences.isEmpty()) fail(String.join("\n", differences) + UPDATE);
    }

    @Test
    void strategiesMatchTheGoldenFile() throws IOException {
        assertMatches(GoldenExport.STRATEGIES, GoldenExport.strategyHashes());
    }

    @Test
    void comparisonsMatchTheGoldenFile() throws IOException {
        List<ComparisonCases.Case> cases = comparisonCases();
        assertMatches(GoldenExport.COMPARISON, GoldenExport.comparisonHashes(cases));
    }

    /** The hashes only prove something about the parts of the comparison the made-up solves reach. */
    @Test
    void theComparedSolvesReachEveryPartOfTheComparison() throws IOException {
        List<ComparisonCases.Case> cases = comparisonCases();
        List<SolveComparison> all = cases.stream().map(ComparisonCases.Case::comparison).toList();
        List<Analyzed> moves = all.stream().flatMap(c -> c.moves().stream()).toList();
        List<Tip> tips = all.stream().flatMap(c -> c.tips().stream()).toList();

        assertTrue(all.stream().anyMatch(SolveComparison::withinBudget), "within the budget");
        assertTrue(all.stream().anyMatch(c -> !c.withinBudget()), "past the budget");
        assertTrue(all.stream().anyMatch(c -> !c.notesPasses().isEmpty()), "notes passes");
        for (Unstuck unstuck : Unstuck.values()) {
            assertTrue(all.stream().flatMap(c -> c.stuck().stream()).anyMatch(s -> s.unstuck() == unstuck), "stuck, then " + unstuck);
        }
        assertTrue(all.stream().flatMap(c -> c.stuck().stream()).anyMatch(s -> s.digits() > 1), "a find of several digits");
        for (Why why : Why.values()) {
            assertTrue(moves.stream().anyMatch(m -> m.mistake() != null && m.mistake().why() == why), "a wrong digit: " + why);
        }
        assertTrue(moves.stream().anyMatch(m -> m.mistake() != null && m.mistake().againstNotes()), "a guess against the notes");
        assertTrue(moves.stream().anyMatch(m -> m.found().size() > 1), "a digit that needed several eliminations");
        assertTrue(moves.stream().anyMatch(m -> !m.check().credited().isEmpty()), "an elimination the notes show");
        assertTrue(moves.stream().anyMatch(m -> m.check().unshown() != null), "an elimination the notes contradict");
        assertTrue(moves.stream().anyMatch(m -> m.check().tried() != 0), "a wrong digit tried first");
        assertTrue(tips.stream().anyMatch(t -> t.skipped() > 0), "a tip past what the notes show");
        assertTrue(tips.stream().anyMatch(t -> !t.then().isEmpty()), "a tip of several moves");
        assertTrue(tips.stream().anyMatch(Tip::sameCell), "a tip for the player's own digit");
        assertTrue(tips.stream().anyMatch(Tip::easier), "a tip easier than the player's digit");
        for (Outcome outcome : Outcome.values()) {
            assertTrue(cases.stream().flatMap(c -> c.solve().moments().stream()).anyMatch(m -> m.outcome() == outcome), "a moment: " + outcome);
        }
    }

    /** Of the saved puzzles rather than new ones: generating them again would take a while, and is checked above. */
    private static List<ComparisonCases.Case> comparisonCases() throws IOException {
        return ComparisonCases.of(GoldenExport.readGeneration(Files.readString(GoldenExport.GENERATION, StandardCharsets.UTF_8)));
    }

    private static void assertMatches(Path file, Map<String, String> actual) throws IOException {
        assertTrue(Files.exists(file), "Missing " + file.toAbsolutePath() + UPDATE);
        Map<String, String> expected = GoldenExport.readHashes(Files.readString(file, StandardCharsets.UTF_8));

        List<String> differences = new ArrayList<>();
        for (String key : actual.keySet()) {
            if (!actual.get(key).equals(expected.get(key))) differences.add(key + " differs");
        }
        for (String key : expected.keySet()) {
            if (!actual.containsKey(key)) differences.add(key + " is no longer produced");
        }
        if (!differences.isEmpty()) fail(String.join("\n", differences) + UPDATE);
    }

    private static String firstDifference(GoldenExport.GenerationCase e, GoldenExport.GenerationCase a) {
        if (!java.util.Objects.equals(e.puzzle(), a.puzzle())) return "puzzle was " + e.puzzle() + ", now " + a.puzzle();
        if (e.score() != a.score()) return "score was " + e.score() + ", now " + a.score();
        if (!java.util.Objects.equals(e.hardest(), a.hardest())) return "hardest was " + e.hardest() + ", now " + a.hardest();
        int n = Math.min(e.steps().size(), a.steps().size());
        for (int i = 0; i < n; i++) {
            if (!e.steps().get(i).equals(a.steps().get(i))) {
                return "step " + i + " was " + e.steps().get(i) + ", now " + a.steps().get(i);
            }
        }
        return "had " + e.steps().size() + " steps, now " + a.steps().size();
    }
}
