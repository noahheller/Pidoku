package dev.noahheller.pidokuengine.strategy;

import dev.noahheller.pidokuengine.BoardPosition;
import dev.noahheller.pidokuengine.PidokuRules;
import dev.noahheller.pidokuengine.searching.SolverSearchState;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Alternating inference chains: "if this digit isn't here, that one is; if that one is, the next
 * isn't; ..." A chain that starts by assuming digit a is <i>not</i> in cell A and ends with digit z
 * <i>in</i> cell Z proves that A is a or Z is z, and anything that clashes with both goes.
 *
 * <p>Links come from {@link DigitLinks}, so every chain is sound for the doubled 1 and 5: a weak
 * link needs a unit with one copy left, and three spots for two 5s give twin links. Which links a
 * chain may use picks the technique:
 * <ul>
 *   <li>{@link Kind#X_CHAIN}: one digit, strong links between cells. Three links is the Skyscraper,
 *       2-String Kite and Turbot Fish family.</li>
 *   <li>{@link Kind#XY_CHAIN}: strong links only inside cells with two candidates. Five links (three
 *       cells) is the XY-Wing.</li>
 *   <li>{@link Kind#AIC}: both, plus weak links between two digits of one cell. Covers the W-Wing
 *       for 1 and 5, which {@link WWingStrategy} doesn't handle.</li>
 * </ul>
 * Chains are found breadth first, so each conclusion comes with its shortest chain, and moves are
 * returned shortest chain first.
 *
 * <p>Not in {@link StrategyEnum}, so the game never uses it: only the strategy experiment
 * ({@code ./gradlew :pidoku-engine:strategyExperiment}) does.
 */
public class ChainStrategy implements Strategy {

    public enum Kind {X_CHAIN, XY_CHAIN, AIC}

    /**
     * A chain and what it eliminates.
     *
     * @param links    how many links (always odd: it starts and ends with a strong link)
     * @param twinLink it uses a twin link (three spots for two copies of 1 or 5)
     * @param doubled  it involves 1 or 5
     * @param nodes    the chain's (cell, digit) steps in order, starting with the assumed-off one
     */
    public record Chain(Move move, int links, boolean twinLink, boolean doubled, List<Node> nodes) {
    }

    public record Node(BoardPosition cell, int digit) {
    }

    private static final int OFF = 0;
    private static final int ON = 1;
    /** Node ids are cell * DIGIT_SLOTS + digit. */
    private static final int DIGIT_SLOTS = 10;

    private final Kind kind;
    private final int minLinks;
    private final int maxLinks;

    public ChainStrategy(Kind kind, int minLinks, int maxLinks) {
        if (minLinks < 3 || minLinks % 2 == 0 || maxLinks < minLinks) {
            throw new IllegalArgumentException("links " + minLinks + ".." + maxLinks + " (odd, at least 3)");
        }
        this.kind = kind;
        this.minLinks = minLinks;
        this.maxLinks = maxLinks;
    }

    @Override
    public List<Move> findAll(SolverSearchState state) {
        return findChains(state).stream().map(Chain::move).toList();
    }

    /** Every chain with a different conclusion, shortest first. */
    public List<Chain> findChains(SolverSearchState state) {
        Graph graph = new Graph(state, kind);
        int nodes = graph.cells * DIGIT_SLOTS;
        int[] dist = new int[nodes * 2];
        int[] parent = new int[nodes * 2];
        boolean[] twinEdge = new boolean[nodes * 2];
        Map<Set<Move.Candidate>, Chain> found = new LinkedHashMap<>();
        ArrayDeque<Integer> queue = new ArrayDeque<>();

        for (int start = 0; start < nodes; start++) {
            if (graph.strong[start] == null) continue;
            Arrays.fill(dist, -1);
            dist[start * 2 + OFF] = 0;
            parent[start * 2 + OFF] = -1;
            queue.add(start * 2 + OFF);
            while (!queue.isEmpty()) {
                int s = queue.poll();
                int node = s / 2;
                if (dist[s] == maxLinks) continue;
                if (s % 2 == OFF) {
                    List<int[]> edges = graph.strong[node];
                    if (edges == null) continue;
                    for (int[] edge : edges) visit(edge[0] * 2 + ON, s, edge[1] == 1, dist, parent, twinEdge, queue);
                } else {
                    int[] edges = graph.weak[node];
                    if (edges == null) continue;
                    for (int to : edges) visit(to * 2 + OFF, s, false, dist, parent, twinEdge, queue);
                }
            }
            for (int end = 0; end < nodes; end++) {
                int links = dist[end * 2 + ON];
                if (links < minLinks) continue;
                List<Move.Candidate> eliminations = conclude(state, graph, start, end);
                if (eliminations.isEmpty()) continue;
                Set<Move.Candidate> key = new LinkedHashSet<>(eliminations);
                Chain existing = found.get(key);
                if (existing != null && existing.links() <= links) continue;
                found.put(key, chain(state, eliminations, end * 2 + ON, links, parent, twinEdge));
            }
        }
        List<Chain> chains = new ArrayList<>(found.values());
        chains.sort(Comparator.comparingInt(Chain::links));
        return chains;
    }

    private static void visit(int to, int from, boolean twin, int[] dist, int[] parent, boolean[] twinEdge,
                              ArrayDeque<Integer> queue) {
        if (dist[to] >= 0) return;
        dist[to] = dist[from] + 1;
        parent[to] = from;
        twinEdge[to] = twin;
        queue.add(to);
    }

    /** What "start's digit is in start's cell, or end's digit is in end's cell" rules out. */
    private static List<Move.Candidate> conclude(SolverSearchState state, Graph graph, int start, int end) {
        int startCell = start / DIGIT_SLOTS, a = start % DIGIT_SLOTS;
        int endCell = end / DIGIT_SLOTS, z = end % DIGIT_SLOTS;
        int size = graph.size;
        List<Move.Candidate> out = new ArrayList<>();
        if (startCell == endCell) {
            // The cell is a or z (if a == z, assuming it isn't a proved it is): its other digits go.
            int mask = graph.mask[startCell];
            for (int d = 0; d < DIGIT_SLOTS; d++) {
                if ((mask & (1 << d)) != 0 && d != a && d != z) out.add(candidate(startCell, d, size));
            }
            return out;
        }
        int sr = startCell / size, sc = startCell % size, er = endCell / size, ec = endCell % size;
        if (a == z) {
            for (int cell = 0; cell < graph.cells; cell++) {
                if (cell == startCell || cell == endCell || (graph.mask[cell] & (1 << a)) == 0) continue;
                int r = cell / size, c = cell % size;
                if (DigitLinks.weak(state, a, r, c, sr, sc) && DigitLinks.weak(state, a, r, c, er, ec)) {
                    out.add(candidate(cell, a, size));
                }
            }
            return out;
        }
        // Different digits in different cells: a in the end cell would rule out both ends, and z in the start cell too.
        if ((graph.mask[endCell] & (1 << a)) != 0 && DigitLinks.weak(state, a, er, ec, sr, sc)) {
            out.add(candidate(endCell, a, size));
        }
        if ((graph.mask[startCell] & (1 << z)) != 0 && DigitLinks.weak(state, z, sr, sc, er, ec)) {
            out.add(candidate(startCell, z, size));
        }
        return out;
    }

    private static Move.Candidate candidate(int cell, int digit, int size) {
        return new Move.Candidate(new BoardPosition(cell / size, cell % size), digit);
    }

    private static Chain chain(SolverSearchState state, List<Move.Candidate> eliminations, int endState, int links,
                               int[] parent, boolean[] twinEdge) {
        PidokuRules rules = state.getRules();
        int size = state.getSize();
        List<Node> nodes = new ArrayList<>();
        boolean twin = false;
        boolean doubled = false;
        for (int s = endState; s >= 0; s = parent[s]) {
            int node = s / 2;
            int digit = node % DIGIT_SLOTS;
            nodes.addFirst(new Node(new BoardPosition(node / DIGIT_SLOTS / size, node / DIGIT_SLOTS % size), digit));
            twin |= twinEdge[s] && parent[s] >= 0;
            doubled |= rules.getDigitFrequency(digit) > 1;
        }
        List<BoardPosition> cells = new ArrayList<>();
        List<Integer> digits = new ArrayList<>();
        for (Node n : nodes) {
            if (cells.isEmpty() || !cells.getLast().equals(n.cell())) cells.add(n.cell());
            if (!digits.contains(n.digit())) digits.add(n.digit());
        }
        Move move = Move.eliminating(eliminations).because(List.of(), cells, digits);
        return new Chain(move, links, twin, doubled, List.copyOf(nodes));
    }

    /** The links available on this board for one kind of chain. */
    private static final class Graph {
        final int size;
        final int cells;
        final int[] mask;
        /** Per node: {to, 1 if a twin link else 0}. Null when there are none. */
        final List<int[]>[] strong;
        /** Per node: nodes it's weakly linked to. Null when there are none. */
        final int[][] weak;

        @SuppressWarnings("unchecked")
        Graph(SolverSearchState state, Kind kind) {
            PidokuRules rules = state.getRules();
            size = state.getSize();
            cells = size * size;
            mask = new int[cells];
            for (int cell = 0; cell < cells; cell++) mask[cell] = state.candidateMask(cell / size, cell % size);
            strong = new List[cells * DIGIT_SLOTS];
            weak = new int[cells * DIGIT_SLOTS][];

            if (kind != Kind.XY_CHAIN) {
                for (int digit : rules.getUniqueDigits()) {
                    for (DigitLinks.StrongLink link : DigitLinks.strongLinks(state, digit)) {
                        int a = id(link.a(), digit), b = id(link.b(), digit);
                        addStrong(a, b, link.twin());
                        addStrong(b, a, link.twin());
                    }
                }
            }
            if (kind != Kind.X_CHAIN) {
                for (int cell = 0; cell < cells; cell++) {
                    if (Integer.bitCount(mask[cell]) != 2) continue;
                    int x = Integer.numberOfTrailingZeros(mask[cell]);
                    int y = Integer.numberOfTrailingZeros(mask[cell] & ~(1 << x));
                    addStrong(cell * DIGIT_SLOTS + x, cell * DIGIT_SLOTS + y, false);
                    addStrong(cell * DIGIT_SLOTS + y, cell * DIGIT_SLOTS + x, false);
                }
            }

            List<Integer> buffer = new ArrayList<>();
            for (int cell = 0; cell < cells; cell++) {
                int r = cell / size, c = cell % size;
                for (int d = 0; d < DIGIT_SLOTS; d++) {
                    if ((mask[cell] & (1 << d)) == 0) continue;
                    buffer.clear();
                    for (int other = 0; other < cells; other++) {
                        if (other == cell || (mask[other] & (1 << d)) == 0) continue;
                        if (DigitLinks.weak(state, d, r, c, other / size, other % size)) buffer.add(other * DIGIT_SLOTS + d);
                    }
                    if (kind == Kind.AIC) {
                        for (int e = 0; e < DIGIT_SLOTS; e++) {
                            if (e != d && (mask[cell] & (1 << e)) != 0) buffer.add(cell * DIGIT_SLOTS + e);
                        }
                    }
                    if (!buffer.isEmpty()) weak[cell * DIGIT_SLOTS + d] = buffer.stream().mapToInt(Integer::intValue).toArray();
                }
            }
        }

        private int id(BoardPosition cell, int digit) {
            return (cell.getRow() * size + cell.getCol()) * DIGIT_SLOTS + digit;
        }

        private void addStrong(int from, int to, boolean twin) {
            if (strong[from] == null) strong[from] = new ArrayList<>();
            strong[from].add(new int[]{to, twin ? 1 : 0});
        }
    }
}
