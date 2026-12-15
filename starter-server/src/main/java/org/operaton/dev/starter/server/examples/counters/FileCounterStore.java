package org.operaton.dev.starter.server.examples.counters;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.Map;

/**
 * Counters kept in memory and persisted to a JSON file after every hit. Meant for local runs where
 * the public Abacus service is not reachable. A corrupt existing file fails startup.
 */
public class FileCounterStore implements CounterStore {

    private static final Logger log = LoggerFactory.getLogger(FileCounterStore.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final Path file;
    private final Map<String, Long> values;

    public FileCounterStore(Path file) {
        this.file = file.toAbsolutePath();
        this.values = load(this.file);
        log.info("Example counters are simulated and persisted in {}", this.file);
    }

    private static Map<String, Long> load(Path file) {
        if (!Files.exists(file)) {
            return new HashMap<>();
        }
        try {
            Map<String, Long> loaded = MAPPER.readValue(file.toFile(), new TypeReference<Map<String, Long>>() {
            });
            if (loaded == null) {
                throw new IllegalStateException("Counter file " + file + " is empty or contains JSON null");
            }
            return new HashMap<>(loaded);
        } catch (tools.jackson.core.JacksonException e) {
            throw new IllegalStateException("Cannot read counter file " + file + ": " + e.getMessage(), e);
        }
    }

    @Override
    public synchronized long get(String key) {
        return values.getOrDefault(key, 0L);
    }

    @Override
    public synchronized long hit(String key) throws IOException {
        long next = values.getOrDefault(key, 0L) + 1;
        Map<String, Long> updated = new HashMap<>(values);
        updated.put(key, next);
        persist(updated);
        values.put(key, next);
        return next;
    }

    private void persist(Map<String, Long> snapshot) throws IOException {
        Path dir = file.getParent();
        Files.createDirectories(dir);
        Path tmp = Files.createTempFile(dir, file.getFileName().toString(), ".tmp");
        try {
            try {
                MAPPER.writeValue(tmp.toFile(), snapshot);
            } catch (tools.jackson.core.JacksonException e) {
                throw new IOException("Cannot write counter file " + file + ": " + e.getMessage(), e);
            }
            try {
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (java.nio.file.AtomicMoveNotSupportedException e) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException | RuntimeException e) {
            try {
                Files.deleteIfExists(tmp);
            } catch (IOException cleanup) {
                e.addSuppressed(cleanup);
            }
            throw e;
        }
    }
}
