package dev.noahheller.pidokuengine.calibration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.noahheller.pidokuengine.PidokuEngine;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.HumanPidokuSolver;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PuzzleAnalysisTest {

    private static final int SIZE = 9;

    @Test
    void readsCsvAsPsqlWritesIt() {
        String text = "id,uses,note,empty\n"
                + "1,\"{\"\"NAKED_PAIR\"\": 2, \"\"X_WING\"\": 1}\",,\"\"\n"
                + "2,\"[1,\n2]\",x,y\n";
        List<List<String>> records = Csv.parse(text);
        assertEquals(3, records.size());
        assertEquals("{\"NAKED_PAIR\": 2, \"X_WING\": 1}", records.get(1).get(1));
        assertNull(records.get(1).get(2), "an unquoted empty field is NULL");
        assertEquals("", records.get(1).get(3), "a quoted empty field is the empty string");
        assertEquals("[1,\n2]", records.get(2).get(1));
    }

    @Test
    void reSolvingReproducesTheGoldenScores() throws IOException {
        for (JsonNode g : golden()) {
            PuzzleFeatures f = PuzzleFeatures.of(PuzzleFeatures.grid(g.get("puzzle").asText(), SIZE), new PidokuRules(SIZE));
            assertTrue(f.solved);
            assertEquals(g.get("score").asInt(), f.score, g.get("profile").asText() + " seed " + g.get("seed"));
            assertEquals(g.get("hardest").asText(), f.hardest.name());
            assertEquals(f.score, f.get("score"));
        }
    }

    @Test
    void fitRecoversPlayerAndPuzzleEffects() {
        Random random = new Random(7);
        int players = 15, puzzles = 40;
        double[] playerEffect = random.doubles(players, -0.5, 0.5).toArray();
        double[] x = random.doubles(puzzles, 0, 10).toArray();
        List<TimeModel.Solve> solves = new ArrayList<>();
        for (int p = 0; p < players; p++) {
            for (int q = 0; q < puzzles; q++) {
                if (random.nextDouble() < 0.5) {
                    solves.add(new TimeModel.Solve(p, q, 5 + playerEffect[p] + 0.2 * x[q] + 0.05 * random.nextGaussian()));
                }
            }
        }
        Function<Long, double[]> features = id -> new double[]{x[(int) (long) id]};
        TimeModel.Fit fit = TimeModel.fit(solves, features, 0.01);
        assertEquals(0.2, fit.coef()[1], 0.01);
        double withFeature = TimeModel.rmse(TimeModel.crossValidate(solves, features, 0.01));
        double without = TimeModel.rmse(TimeModel.crossValidate(solves, id -> new double[0], 0.01));
        assertTrue(withFeature < 0.1, "held-out error " + withFeature);
        assertTrue(without > 3 * withFeature, "the feature should matter: " + without + " vs " + withFeature);

        TimeModel.Effects effects = TimeModel.effects(solves);
        double[] estimated = new double[puzzles];
        for (int q = 0; q < puzzles; q++) estimated[q] = effects.puzzles().get((long) q);
        assertTrue(Stats.spearman(x, estimated) > 0.95);
    }

    /** The whole pipeline on golden puzzles with made-up solves, as export.sql would write them. */
    @Test
    void analysesAnExport(@TempDir Path dir) throws IOException {
        Path data = dir.resolve("data");
        List<List<?>> puzzleRows = new ArrayList<>();
        List<JsonNode> golden = golden();
        String[] labels = {"EASY", "MEDIUM", "HARD"};
        for (int i = 0; i < golden.size(); i++) {
            JsonNode g = golden.get(i);
            String givens = g.get("puzzle").asText();
            var trace = new HumanPidokuSolver(new PidokuRules(SIZE)).solve(PuzzleFeatures.grid(givens, SIZE)).getSolveTrace();
            StringBuilder solution = new StringBuilder();
            for (int[] row : trace.reconstructSolution(PuzzleFeatures.grid(givens, SIZE))) for (int v : row) solution.append(v);
            long clues = givens.chars().filter(c -> c != '0').count();
            puzzleRows.add(List.of(i + 1, "DAILY", SIZE, givens, solution.toString(), clues, labels[i % 3], g.get("score").asInt(),
                    0, 0, 0, g.get("hardest").asText(), "{\"" + g.get("hardest").asText() + "\": 1}", PidokuEngine.VERSION, i,
                    "2026-11-20 08:00:00+00", "2026-11-" + (10 + i / 3)));
        }
        Csv.write(data.resolve("puzzles.csv"), List.of("id", "source", "size", "givens", "solution", "clue_count", "difficulty", "score",
                "dependency", "max_step_cost", "bottleneck_steps", "hardest_strategy", "strategy_uses", "engine_version", "seed",
                "created_at", "daily_date"), puzzleRows);

        Random random = new Random(3);
        List<List<?>> attemptRows = new ArrayList<>();
        long id = 1;
        for (int player = 1; player <= 6; player++) {
            for (List<?> p : puzzleRows) {
                long seconds = 30 + 4L * (Integer) p.get(7) + random.nextInt(60);
                boolean done = random.nextDouble() < 0.85;
                String progress = done ? null : "[" + "0,".repeat(SIZE * SIZE - 1) + "0]";
                attemptRows.add(java.util.Arrays.asList(id++, player, p.get(0), "2026-11-20 08:00:00+00",
                        done ? "2026-11-20 09:00:00+00" : null, done ? seconds * 1100 : null, done ? seconds * 1000 : null,
                        random.nextInt(3), 0, 0, "f", "f", null, progress, done ? null : "1000", null));
            }
        }
        Csv.write(data.resolve("attempts.csv"), List.of("id", "player_id", "puzzle_id", "started_at", "completed_at", "elapsed_ms",
                "active_ms", "mistakes", "hints_used", "hint_penalty_ms", "late", "auto_notes_used", "last_hint_key", "progress_values",
                "progress_active_ms", "progress_updated_at"), attemptRows);

        Path out = dir.resolve("out");
        new PuzzleAnalysis(data, out).run();

        String summary = Files.readString(out.resolve("summary.md"));
        assertTrue(summary.contains("re-solve to a different score or hardest strategy"), summary);
        assertTrue(summary.contains(" 0 re-solve to a different"), "no drift on golden puzzles:\n" + summary);
        assertTrue(summary.contains("## Does the score predict solve time?"));
        assertTrue(summary.contains("current score"));
        for (String file : List.of("features.csv", "solves.csv", "models.csv", "puzzle_effects.csv", "stuck.csv")) {
            assertTrue(Files.exists(out.resolve(file)), file);
        }
        List<Map<String, String>> stuck = Csv.read(out.resolve("stuck.csv"));
        assertTrue(!stuck.isEmpty(), "unfinished attempts should be analysed");
    }

    private static List<JsonNode> golden() throws IOException {
        try (InputStream in = PuzzleAnalysisTest.class.getResourceAsStream("/golden/generation.json")) {
            List<JsonNode> all = new ArrayList<>();
            new ObjectMapper().readTree(in).forEach(all::add);
            return all;
        }
    }
}
