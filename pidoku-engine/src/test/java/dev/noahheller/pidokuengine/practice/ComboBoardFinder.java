package dev.noahheller.pidokuengine.practice;

import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.generation.DifficultyProfile;
import dev.noahheller.pidokuengine.generation.PidokuBuilder;
import dev.noahheller.pidokuengine.searching.SearchUtils;
import dev.noahheller.pidokuengine.searching.SolverSearchState;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver;
import dev.noahheller.pidokuengine.solving.HumanPidokuSolver.NextMove;
import dev.noahheller.pidokuengine.solving.PidokuPuzzle;
import dev.noahheller.pidokuengine.strategy.StrategyEnum;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.LongStream;

/**
 * Finds boards for the combo lessons ({@code LessonExport.COMBOS}): moments in a real solve where an
 * elimination technique is the easiest move and taking its candidates out leaves a single. Not
 * part of build or CI. Run it when the combo boards need picking again:
 *
 * <pre>./gradlew :pidoku-engine:comboBoards --args=150   (seeds per profile, default 10)</pre>
 *
 * <p>For each technique it prints the clearest boards, one per puzzle, ready to paste: the
 * technique has one move on the board (so there's no doubt which one opens the single), then the
 * fewest singles it opens (one is clearest), then the fewest notes.
 */
public final class ComboBoardFinder {

    private static final int SHOWN = 8;

    private record Found(String profile, long seed, String givens, int step, StrategyEnum first, StrategyEnum single,
                         int moves, int singles, int empty, int notes) {
    }

    private ComboBoardFinder() {
    }

    public static void main(String[] args) {
        int seeds = args.length > 0 ? Integer.parseInt(args[0]) : 10;
        PidokuRules rules = new PidokuRules(9);
        List<Found> all = new ArrayList<>();
        for (DifficultyProfile profile : DifficultyProfile.premadeProfiles()) {
            long start = System.nanoTime();
            List<Found> found = LongStream.rangeClosed(1, seeds).parallel()
                    .mapToObj(seed -> find(rules, profile, seed)).flatMap(List::stream).toList();
            all.addAll(found);
            System.err.printf("%s: %d combos from %d puzzles in %d s%n", profile.name, found.size(), seeds,
                    (System.nanoTime() - start) / 1_000_000_000);
        }
        Map<StrategyEnum, List<Found>> byFirst = new EnumMap<>(StrategyEnum.class);
        for (Found f : all) byFirst.computeIfAbsent(f.first(), k -> new ArrayList<>()).add(f);
        byFirst.forEach((first, found) -> {
            System.out.println();
            System.out.printf("%s: %d combos, %d with one move%n", first, found.size(),
                    found.stream().filter(f -> f.moves() == 1).count());
            Set<String> puzzles = new HashSet<>();
            found.stream()
                    .sorted(Comparator.comparingInt(Found::moves).thenComparingInt(Found::singles).thenComparingInt(Found::notes))
                    .filter(f -> puzzles.add(f.givens()))
                    .limit(SHOWN)
                    .forEach(f -> System.out.printf("        new Board(\"%s\", %d), // %s seed %d, %d empty, %d notes, %d move(s), then %d single(s), %s%n",
                            f.givens(), f.step(), f.profile(), f.seed(), f.empty(), f.notes(), f.moves(), f.singles(), f.single()));
        });
    }

    private static List<Found> find(PidokuRules rules, DifficultyProfile profile, long seed) {
        PidokuPuzzle puzzle = PidokuBuilder.standard(rules).generate(profile, seed);
        if (puzzle == null) return List.of();
        StringBuilder givens = new StringBuilder();
        for (int[] row : puzzle.getPuzzle()) for (int v : row) givens.append(v);
        SolverSearchState state = SolverSearchState.from(rules, puzzle.getPuzzle());
        List<Found> out = new ArrayList<>();
        for (int step = 0; !SearchUtils.isSolved(state); step++) {
            NextMove next = HumanPidokuSolver.nextMove(state).orElseThrow();
            if (!next.strategy().placesDigits()) {
                SolverSearchState after = Drill.state(rules, state.toArray(), SearchUtils.notesOf(state));
                next.move().applyTo(after);
                Optional<NextMove> then = HumanPidokuSolver.nextMove(after);
                if (then.isPresent() && then.get().strategy().isSingle()) {
                    int singles = 0;
                    for (StrategyEnum s : StrategyEnum.values()) if (s.isSingle()) singles += s.getStrategy().findAll(after).size();
                    out.add(new Found(profile.name, seed, givens.toString(), step, next.strategy(), then.get().strategy(),
                            next.strategy().getStrategy().findAll(state).size(), singles, SearchUtils.countEmpty(state),
                            Arrays.stream(SearchUtils.notesOf(state)).map(Integer::bitCount).sum()));
                }
            }
            next.move().applyTo(state);
        }
        return out;
    }
}
