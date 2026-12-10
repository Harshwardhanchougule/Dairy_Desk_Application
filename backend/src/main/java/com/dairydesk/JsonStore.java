package com.dairydesk;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class JsonStore {
    private final ObjectMapper mapper = new ObjectMapper();
    private final Path file;

    public JsonStore(String fileName) {
        Path localDatabase = Path.of("dummy-database").toAbsolutePath().normalize();
        Path parentDatabase = Path.of("..", "dummy-database").toAbsolutePath().normalize();
        Path database = Files.isDirectory(localDatabase) ? localDatabase : parentDatabase;
        this.file = database.resolve(fileName);
    }

    public synchronized List<Map<String,Object>> read() {
        try {
            if (!Files.exists(file)) return new ArrayList<>();
            return mapper.readValue(Files.readString(file, StandardCharsets.UTF_8),
                    new TypeReference<List<Map<String,Object>>>() {});
        } catch (Exception e) {
            throw new RuntimeException("Unable to read " + file, e);
        }
    }

    public synchronized void write(List<Map<String,Object>> rows) {
        try {
            Files.createDirectories(file.getParent());
            mapper.writerWithDefaultPrettyPrinter().writeValue(file.toFile(), rows);
        } catch (Exception e) {
            throw new RuntimeException("Unable to write " + file, e);
        }
    }

    public synchronized Map<String,Object> create(Map<String,Object> body, String prefix) {
        List<Map<String,Object>> rows = read();
        int next = rows.stream().map(row -> String.valueOf(row.get("id")))
                .filter(id -> id.startsWith(prefix)).mapToInt(id -> {
                    try { return Integer.parseInt(id.replace(prefix, "")); } catch(Exception e) { return 0; }
                }).max().orElse(0) + 1;
        Map<String,Object> row = new LinkedHashMap<>(body);
        row.put("id", prefix + String.format("%03d", next));
        rows.add(row);
        write(rows);
        return row;
    }
}
