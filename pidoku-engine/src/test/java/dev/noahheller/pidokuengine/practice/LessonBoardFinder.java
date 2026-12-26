package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.LongStream;

/**
 * Finds boards for the practice lessons ({@link LessonExport}) and shows how often each technique
 * comes up as a drill in each difficulty. Not part of build or CI. Run it when the lesson boards
 * need picking again (an engine change made {@code LessonExport} fail):
 *
 * <pre>./gradlew :pidoku-engine:lessonBoards --args=150   (seeds per profile, default 10)</pre>
 *
 * <p>For each technique it prints the clearest boards, one per puzzle, each line ready to paste
 * into {@code LessonExport.BOARDS}:
 * <ul>
 *     <li>Singles (no notes shown): mid-game boards, {@link #MID_GAME} empty cells, as a player
 *     meets them, neither crowded nor nearly done; then the fewest moves.</li>
 *     <li>The rest: the fewest moves of the technique (one is clearest), then the fewest notes to
 *     read through.</li>
 * </ul>
 */
public final class LessonBoardFinder {

    private static final int SHOWN = 8;
    /** The empty cells a single's board should have. */
    private static final int MID_GAME_MIN = 30, MID_GAME_MAX = 45;
    private static final String MID_GAME = MID_GAME_MIN + "-" + MID_GAME_MAX;

    private record Found(String profile, long seed, String givens, Drill drill, int moves) {

        /** Candidates in the notes. */
        int notes() {
            return Arrays.stream(drill.notes()).map(Integer::bitCount).sum();
        }

        boolean midGame() {
            return drill.empty() >= MID_GAME_MIN && drill.empty() <= MID_GAME_MAX;
        }
    }

    private LessonBoardFinder() {
    }

    public static void main(String[] args) {
        int seeds = args.length > 0 ? Integer.parseInt(args[0]) : 10;
        PidokuRules rules = new PidokuRules(9);
        Map<StrategyEnum, List<Found>> byStrategy = new EnumMap<>(StrategyEnum.class);
        Map<String, Map<StrategyEnum, Integer>> counts = new LinkedHashMap<>();

        for (DifficultyProfile profile : DifficultyProfile.premadeProfiles()) {
            long start = System.nanoTime();
            List<Found> found = LongStream.rangeClosed(1, seeds).parallel()
                    .mapToObj(seed -> find(rules, profile, seed))
                    .flatMap(List::stream)
                    .toList();
            Map<StrategyEnum, Integer> tally = new EnumMap<>(StrategyEnum.class);
            for (Found f : found) {
                tally.merge(f.drill().strategy(), 1, Integer::sum);
                byStrategy.computeIfAbsent(f.drill().strategy(), s -> new ArrayList<>()).add(f);
            }
            counts.put(profile.name, tally);
            System.err.printf("%s: %d drills from %d puzzles in %d s%n", profile.name, found.size(), seeds,
                    (System.nanoTime() - start) / 1_000_000_000);
        }

        System.out.println("Drills per technique (" + seeds + " puzzles per difficulty):");
        counts.forEach((profile, tally) -> System.out.println("  " + profile + ": " + tally));
        for (StrategyEnum strategy : StrategyEnum.values()) {
            System.out.println();
            System.out.println(strategy + ":");
            Set<String> puzzles = new HashSet<>();
            Comparator<Found> clearest = strategy.placesDigits()
                    ? Comparator.comparing((Found f) -> !f.midGame()).thenComparingInt(Found::moves)
                    : Comparator.comparingInt(Found::moves).thenComparingInt(Found::notes);
            byStrategy.getOrDefault(strategy, List.of()).stream()
                    .sorted(clearest)
                    .filter(f -> puzzles.add(f.givens()))
                    .limit(SHOWN)
                    .forEach(f -> System.out.printf("        new Board(\"%s\", %d), // %s seed %d, %d empty, %d notes, %d move(s)%n",
                            f.givens(), f.drill().step(), f.profile(), f.seed(), f.drill().empty(), f.notes(), f.moves()));
        }
    }

    private static List<Found> find(PidokuRules rules, DifficultyProfile profile, long seed) {
        PidokuPuzzle puzzle = PidokuBuilder.standard(rules).generate(profile, seed);
        if (puzzle == null) return List.of();
        String givens = digits(puzzle.getPuzzle());
        return DrillExtractor.extract(rules, puzzle.getPuzzle()).stream()
                .map(d -> new Found(profile.name, seed, givens, d,
                        d.strategy().getStrategy().findAll(d.state(rules)).size()))
                .toList();
    }

    private static String digits(int[][] grid) {
        StringBuilder s = new StringBuilder();
        for (int[] row : grid) for (int v : row) s.append(v);
        return s.toString();
    }
}
