package dev.noahheller.pidoku.pidokuapi.practice;

import dev.noahheller.pidokuengine.strategy.StrategyEnum;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The combo lessons, a thank-you for supporters: an elimination technique, then the single it
 * leaves. Written by the engine ({@code ./gradlew :pidoku-engine:exportLessons}) to
 * {@code practice/combos.json} on the classpath, and served as is. Unlike the free lessons they
 * aren't bundled with the frontend, so only supporters get the boards.
 *
 * <p>Read on first use rather than at startup, which the {@code api} profile keeps short.
 */
@Component
public class ComboLessons {

    static final String RESOURCE = "practice/combos.json";
    /** How a finished combo is kept in {@code lesson_completions}, next to the techniques' lessons. */
    static final String COMPLETION_PREFIX = "COMBO_";

    private final JsonMapper json;
    private volatile Map<StrategyEnum, ObjectNode> combos;

    ComboLessons(JsonMapper json) {
        this.json = json;
    }

    /** The techniques with a combo lesson, cheapest first. */
    List<StrategyEnum> strategies() {
        return List.copyOf(load().keySet());
    }

    /**
     * The technique's combo lesson: {@code strategy}, {@code tier}, {@code size}, an
     * {@code example} and the boards to {@code practice}, each with a {@code first} and a
     * {@code then} stage.
     */
    Optional<JsonNode> combo(StrategyEnum strategy) {
        return Optional.ofNullable(load().get(strategy));
    }

    /** The {@code lesson_completions} key for the technique's combo. */
    static String completionKey(StrategyEnum strategy) {
        return COMPLETION_PREFIX + strategy.name();
    }

    /** The technique a {@code lesson_completions} key is a combo of, if it's one. */
    public static Optional<StrategyEnum> comboOf(String completionKey) {
        if (!completionKey.startsWith(COMPLETION_PREFIX)) return Optional.empty();
        try {
            return Optional.of(StrategyEnum.valueOf(completionKey.substring(COMPLETION_PREFIX.length())));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private Map<StrategyEnum, ObjectNode> load() {
        Map<StrategyEnum, ObjectNode> loaded = combos;
        if (loaded != null) return loaded;
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            JsonNode file = json.readTree(in);
            int size = file.get("size").asInt();
            Map<StrategyEnum, ObjectNode> byStrategy = new EnumMap<>(StrategyEnum.class);
            for (JsonNode combo : file.get("combos")) {
                ObjectNode lesson = ((ObjectNode) combo).deepCopy();
                lesson.put("size", size);
                byStrategy.put(StrategyEnum.valueOf(lesson.get("strategy").asString()), lesson);
            }
            loaded = Collections.unmodifiableMap(byStrategy);
        } catch (IOException e) {
            throw new UncheckedIOException("Can't read " + RESOURCE, e);
        }
        combos = loaded;
        return loaded;
    }
}
