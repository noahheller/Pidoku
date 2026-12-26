package dev.noahheller.pidokuengine;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The engine's packages are layers: each imports only from the ones before it in {@link #LAYERS}, so
 * none of them depend on each other in a circle. Reads the imports from the sources.
 */
class PackageLayersTest {

    /** Lowest first. The basics (the root package, "", and utils) count as one layer. */
    private static final List<Set<String>> LAYERS = List.of(
            Set.of("", "utils"),
            Set.of("searching"),
            Set.of("strategy"),
            Set.of("solving"),
            Set.of("generation"),
            Set.of("explain"),
            Set.of("practice"),
            Set.of("comparison"));

    /** Developer tools that run on their own, and the higher packages each may import from. Nothing imports them. */
    private static final Map<String, Set<String>> TOOLS = Map.of(
            "Main.java", Set.of("solving", "generation"),
            "explain/LessonExport.java", Set.of("practice"));

    /** Gradle runs the engine's tests from pidoku-engine/. */
    private static final Path SOURCES = Path.of("src/main/java/dev/noahheller/pidokuengine");
    private static final Pattern IMPORT =
            Pattern.compile("^import (?:static )?dev\\.noahheller\\.pidokuengine\\.((?:[a-z]\\w*\\.)*)[A-Z*]", Pattern.MULTILINE);

    @Test
    void eachPackageImportsOnlyFromTheLayersBelowIt() throws IOException {
        List<Path> files;
        try (Stream<Path> walk = Files.walk(SOURCES)) {
            files = walk.filter(p -> p.toString().endsWith(".java")).map(SOURCES::relativize).sorted().toList();
        }
        assertTrue(files.size() > 40, "found the sources: " + files.size());

        List<String> wrong = new ArrayList<>();
        for (Path file : files) {
            String name = file.toString().replace('\\', '/');
            String from = file.getParent() == null ? "" : file.getParent().toString().replace('\\', '.').replace('/', '.');
            Matcher imports = IMPORT.matcher(Files.readString(SOURCES.resolve(file)));
            while (imports.find()) {
                String to = imports.group(1).isEmpty() ? "" : imports.group(1).substring(0, imports.group(1).length() - 1);
                if (layer(to) > layer(from) && !TOOLS.getOrDefault(name, Set.of()).contains(to)) wrong.add(name + " imports from " + to);
            }
        }
        assertEquals(List.of(), wrong);
    }

    private static int layer(String packageName) {
        for (int i = 0; i < LAYERS.size(); i++) if (LAYERS.get(i).contains(packageName)) return i;
        throw new AssertionError("Add the package \"" + packageName + "\" to LAYERS, above everything it imports from");
    }
}
