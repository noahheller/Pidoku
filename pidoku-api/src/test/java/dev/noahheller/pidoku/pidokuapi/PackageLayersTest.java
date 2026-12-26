package dev.noahheller.pidoku.pidokuapi;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The API's packages are layers: each uses only the ones in layers before its own in {@link #LAYERS},
 * so none of them depend on each other in a circle, and features side by side don't know each other.
 * Where a lower one needs something of a higher one, it has an interface that the higher one
 * implements (as {@code player.PlayerData}). Reads the sources, as the engine's test of the same name.
 */
class PackageLayersTest {

    /** Lowest first. The application class, in the root package, is above them all. */
    private static final List<Set<String>> LAYERS = List.of(
            Set.of("common", "config", "web"),
            Set.of("player"),
            Set.of("puzzle"),
            Set.of("daily", "event", "practice", "solvelog", "supporter"),
            Set.of("attempt", "streak"),
            Set.of("breakdown", "friend", "generation", "leaderboard", "party", "profile", "stats"));

    /** Gradle runs the API's tests from pidoku-api/. */
    private static final Path SOURCES = Path.of("src/main/java/dev/noahheller/pidoku/pidokuapi");
    /** A package used: in an import, or in a class's full name in the code. */
    private static final Pattern USE = Pattern.compile("\\bdev\\.noahheller\\.pidoku\\.pidokuapi\\.([a-z]\\w*)\\.[A-Z*]");

    @Test
    void eachPackageUsesOnlyTheLayersBelowIt() throws IOException {
        List<Path> files;
        try (Stream<Path> walk = Files.walk(SOURCES)) {
            files = walk.filter(file -> file.toString().endsWith(".java")).map(SOURCES::relativize)
                    .filter(file -> file.getNameCount() > 1).toList();
        }
        assertThat(files).as("the sources").hasSizeGreaterThan(100);

        Set<String> wrong = new TreeSet<>();
        for (Path file : files) {
            String from = file.getName(0).toString();
            Matcher uses = USE.matcher(Files.readString(SOURCES.resolve(file)));
            while (uses.find()) {
                String to = uses.group(1);
                if (!to.equals(from) && layer(to) >= layer(from)) {
                    wrong.add(from + "/" + file.getFileName() + " uses " + to);
                }
            }
        }
        assertThat(wrong).isEmpty();
    }

    private static int layer(String packageName) {
        for (int i = 0; i < LAYERS.size(); i++) {
            if (LAYERS.get(i).contains(packageName)) {
                return i;
            }
        }
        throw new AssertionError("Add the package \"" + packageName + "\" to LAYERS, above everything it uses");
    }
}
