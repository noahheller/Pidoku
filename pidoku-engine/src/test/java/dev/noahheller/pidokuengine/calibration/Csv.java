package dev.noahheller.pidokuengine.calibration;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Reads and writes CSV as psql's {@code \copy ... WITH (FORMAT csv, HEADER)} does: quoted fields
 * with {@code ""} for a quote and newlines allowed inside, an unquoted empty field for NULL (read as
 * {@code null}) and a quoted empty one for the empty string.
 */
public final class Csv {

    private Csv() {
    }

    public static List<Map<String, String>> read(Path file) throws IOException {
        List<List<String>> records = parse(Files.readString(file));
        if (records.isEmpty()) return List.of();
        List<String> header = records.getFirst();
        List<Map<String, String>> rows = new ArrayList<>();
        for (List<String> record : records.subList(1, records.size())) {
            if (record.size() != header.size()) {
                throw new IOException(file + ": a row has " + record.size() + " fields, the header " + header.size());
            }
            Map<String, String> row = new LinkedHashMap<>();
            for (int i = 0; i < header.size(); i++) row.put(header.get(i), record.get(i));
            rows.add(row);
        }
        return rows;
    }

    static List<List<String>> parse(String text) {
        List<List<String>> records = new ArrayList<>();
        List<String> record = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;      // inside quotes right now
        boolean wasQuoted = false;   // this field had quotes, so empty means "" rather than NULL
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    field.append(c);
                }
            } else if (c == '"') {
                quoted = true;
                wasQuoted = true;
            } else if (c == ',') {
                record.add(value(field, wasQuoted));
                field.setLength(0);
                wasQuoted = false;
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') i++;
                record.add(value(field, wasQuoted));
                records.add(record);
                record = new ArrayList<>();
                field.setLength(0);
                wasQuoted = false;
            } else {
                field.append(c);
            }
            i++;
        }
        if (!field.isEmpty() || wasQuoted || !record.isEmpty()) {
            record.add(value(field, wasQuoted));
            records.add(record);
        }
        return records;
    }

    private static String value(StringBuilder field, boolean wasQuoted) {
        return field.isEmpty() && !wasQuoted ? null : field.toString();
    }

    public static void write(Path file, List<String> header, List<? extends List<?>> rows) throws IOException {
        StringBuilder out = new StringBuilder();
        line(out, header);
        for (List<?> row : rows) line(out, row);
        Files.createDirectories(file.toAbsolutePath().getParent());
        Files.writeString(file, out);
    }

    private static void line(StringBuilder out, List<?> values) {
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) out.append(',');
            out.append(format(values.get(i)));
        }
        out.append('\n');
    }

    private static String format(Object value) {
        if (value == null) return "";
        String s = value instanceof Double d ? String.format(Locale.ROOT, "%.4f", d) : value.toString();
        if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) {
            return '"' + s.replace("\"", "\"\"") + '"';
        }
        return s;
    }
}
